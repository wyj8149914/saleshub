import { InvoiceOcrDto, InvoiceUploadDto } from '../../../dto/invoice.dto';
import { InvoiceOcrService, UploadFileItem } from '../ocr.service';

// ==================== Mock 基础设施 ====================

/** OCR 接口 mock(识别服务内部通过 axios 调用腾讯云 OCR 中转服务) */
const mockAxiosPost = jest.fn();

jest.mock('axios', () => ({
    __esModule: true,
    default: { post: (...args: unknown[]) => mockAxiosPost(...args) },
}));

// p-limit 为 ESM 包,jest(CJS)无法直接解析;批量上传不在本套覆盖范围,桩化即可
jest.mock('p-limit', () => ({
    __esModule: true,
    default: () => (fn: () => unknown) => fn(),
}));

/** MinIO 上传 mock */
const mockUpload = jest.fn();

jest.mock('../../file.service', () => ({
    __esModule: true,
    fileService: { upload: (...args: unknown[]) => mockUpload(...args) },
}));

/** 字段解析 mock(用例直接控制解析产物,聚焦方向字段的入库逻辑) */
const mockMapInvoiceItem = jest.fn();

jest.mock('../invoice.mapper', () => ({
    mapInvoiceItem: (...args: unknown[]) => mockMapInvoiceItem(...args),
}));

/** 审计日志 mock(工厂内惰性转发,规避变量提升 TDZ) */
const mockRecordOperation = jest.fn().mockResolvedValue(undefined);

jest.mock('../../log', () => ({
    recordOperation: (...args: unknown[]) => mockRecordOperation(...args),
}));

/** OCR 单张识别成功的原始响应结构 */
const okOcrResponse = {
    result: 0,
    msg: 'OK',
    datas: {
        RequestId: 'req-1',
        MixedInvoiceItems: [{ Code: 'OK', Page: 1, SubType: 'VatElectronicInvoiceFull' }],
    },
};

/** 各实体仓储 mock,按实体类名路由 */
const mockRepos = new Map<string, Record<string, jest.Mock>>();

function getMockRepo(entityName: string): Record<string, jest.Mock> {
    if (!mockRepos.has(entityName)) {
        mockRepos.set(entityName, {
            findOne: jest.fn(),
            find: jest.fn(),
            update: jest.fn(),
            save: jest.fn(),
        });
    }
    return mockRepos.get(entityName)!;
}

// 服务模块加载时即通过 AppDataSource.getRepository 获取仓储,须在导入前完成 mock
jest.mock('../../../config/database.config', () => ({
    AppDataSource: {
        getRepository: (entity: { name: string }) => getMockRepo(entity.name),
    },
}));

/** 取某实体仓储 mock */
function repo(entityName: string): Record<string, jest.Mock> {
    return getMockRepo(entityName);
}

/** 构造上传文件输入 */
function makeFile(): UploadFileItem {
    return {
        buffer: Buffer.from('fake-image'),
        originalname: 'invoice.pdf',
        mimetype: 'application/pdf',
        size: 9,
    };
}

/** 构造解析成功的基础发票字段 */
const mappedInvoice = {
    invoice_type: 16,
    sub_type: 'VatElectronicInvoiceFull',
    sub_type_desc: '电子发票(普通发票)',
    invoice_number: 'N20261203001',
    total_amount: '100.00',
};

beforeEach(() => {
    jest.clearAllMocks();
    repo('Invoice').findOne.mockResolvedValue(null); // 无同号发票,走正常入库
    repo('Invoice').save.mockImplementation(async (data: unknown) => data);
    mockAxiosPost.mockResolvedValue({ data: okOcrResponse });
    mockMapInvoiceItem.mockReturnValue({ result: 0, data: { ...mappedInvoice } });
    mockUpload.mockResolvedValue({
        result: 0,
        msg: 'success',
        datas: { relation_id: 'file-1' },
    });
});

// ==================== 进销项方向入库 ====================

describe('InvoiceOcrService(进销项方向)', () => {
    test('上传接口:进项发票缺少性质、用途或对公标识时拒绝识别,且不产生 MinIO 文件', async () => {
        const dto = new InvoiceUploadDto();
        dto.user_id = 'u1';
        dto.invoice_direction = 1;
        dto.invoice_nature = 1;
        dto.invoice_purpose = 3;
        // is_corporate 缺失

        const result = await new InvoiceOcrService().uploadAndRecognize(makeFile(), dto);

        expect(result.result).toBe(1);
        expect(result.msg).toContain('对公转账');
        expect(mockUpload).not.toHaveBeenCalled();
        expect(repo('Invoice').save).not.toHaveBeenCalled();
    });

    test('上传接口:销项发票不收集性质用途与对公标识,入库强制留空且方向为销项', async () => {
        const dto = new InvoiceUploadDto();
        dto.user_id = 'u1';
        dto.invoice_direction = 2;
        dto.is_corporate = 2;
        // 销项不传 invoice_nature / invoice_purpose,is_corporate 误传也强制非对公

        const result = await new InvoiceOcrService().uploadAndRecognize(makeFile(), dto);

        expect(result.result).toBe(0);
        expect(repo('Invoice').save).toHaveBeenCalledWith(
            expect.objectContaining({
                invoice_direction: 2,
                invoice_nature: null,
                invoice_purpose: null,
                is_corporate: 1,
            })
        );
    });

    test('上传接口:进项发票按传入性质用途与对公标识入库,方向为进项', async () => {
        const dto = new InvoiceUploadDto();
        dto.user_id = 'u1';
        dto.invoice_direction = 1;
        dto.invoice_nature = 1;
        dto.invoice_purpose = 3;
        dto.is_corporate = 2;

        const result = await new InvoiceOcrService().uploadAndRecognize(makeFile(), dto);

        expect(result.result).toBe(0);
        expect(repo('Invoice').save).toHaveBeenCalledWith(
            expect.objectContaining({
                invoice_direction: 1,
                invoice_nature: 1,
                invoice_purpose: 3,
                is_corporate: 2,
            })
        );
    });

    test('识别重试接口:未传方向时默认按进项入库,对公标识未传默认非对公(兼容历史调用)', async () => {
        const dto = new InvoiceOcrDto();
        dto.file_id = 'file-1';
        dto.user_id = 'u1';
        // invoice_direction / is_corporate 未传

        const result = await new InvoiceOcrService().recognizeBuffer(Buffer.from('x'), dto);

        expect(result.result).toBe(0);
        expect(repo('Invoice').save).toHaveBeenCalledWith(
            expect.objectContaining({ invoice_direction: 1, is_corporate: 1 })
        );
    });

    test('识别重试接口:销项发票即使误传性质用途与对公标识,入库也强制留空/非对公', async () => {
        const dto = new InvoiceOcrDto();
        dto.file_id = 'file-1';
        dto.user_id = 'u1';
        dto.invoice_direction = 2;
        dto.invoice_nature = 1;
        dto.invoice_purpose = 2;
        dto.is_corporate = 2;

        const result = await new InvoiceOcrService().recognizeBuffer(Buffer.from('x'), dto);

        expect(result.result).toBe(0);
        expect(repo('Invoice').save).toHaveBeenCalledWith(
            expect.objectContaining({
                invoice_direction: 2,
                invoice_nature: null,
                invoice_purpose: null,
                is_corporate: 1,
            })
        );
    });
});
