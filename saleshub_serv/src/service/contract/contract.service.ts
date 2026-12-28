import dayjs from 'dayjs';
import { EntityManager, In } from 'typeorm';
import { v7 } from 'uuid';
import { AppDataSource } from '../../config/database.config';
import { generateFileUrl } from '../../config/minio.config';
import { Contract, ContractItem } from '../../entity/contract.entity';
import { Invoice } from '../../entity/invoice.entity';
import { MinioFile } from '../../entity/file.entity';
import {
    BindContractInvoiceDto,
    CreateContractDto,
    DeleteContractDto,
    ListContractDto,
    ContractIdDto,
    ContractItemDto,
    ListUnboundContractInvoiceDto,
    UnbindContractInvoiceDto,
    UpdateContractDto,
    UpdateContractStatusDto,
} from '../../dto/contract.dto';
import {
    CONTRACT_NO_PREFIX,
    CONTRACT_SUB_TYPES,
    ContractBizStatus,
    ContractCategory,
} from '../../interfaces/contract.enum';
import { CommonStatus, YesNo } from '../../interfaces/common.enum';
import { getLogger } from '../../utils/logger.util';
import { BusinessError } from '../../utils/error.util';
import { recordOperation } from '../log';

/** 合同状态中文名(日志/操作记录用) */
const CONTRACT_STATUS_LABELS: Record<ContractBizStatus, string> = {
    [ContractBizStatus.Active]: '执行中',
    [ContractBizStatus.Terminated]: '已终止',
};

/** 分类中文名(报错与操作记录用) */
const CATEGORY_LABELS: Record<ContractCategory, string> = {
    [ContractCategory.Income]: '收入',
    [ContractCategory.Expense]: '支出',
    [ContractCategory.Labor]: '人力',
    [ContractCategory.Asset]: '资产',
    [ContractCategory.Other]: '其他',
};

/** 分类专属字段归属:字段名 → 允许填写的分类集合 */
const CATEGORY_FIELD_SCOPES: Record<string, ContractCategory[]> = {
    counterparty: [ContractCategory.Income, ContractCategory.Expense],
    contact_name: [ContractCategory.Income, ContractCategory.Expense],
    contact_phone: [ContractCategory.Income, ContractCategory.Expense],
    prepay_amount: [ContractCategory.Income, ContractCategory.Expense],
    final_amount: [ContractCategory.Income, ContractCategory.Expense],
    total_amount: [ContractCategory.Income, ContractCategory.Expense],
    invoice_ids: [ContractCategory.Income, ContractCategory.Expense],
    end_date: [ContractCategory.Income, ContractCategory.Expense],
    invoice_requirement: [ContractCategory.Income],
    planned_end_date: [ContractCategory.Income],
    remind_date: [ContractCategory.Income],
    is_invoiced: [ContractCategory.Income],
    remit_type: [ContractCategory.Expense],
    is_invoice_received: [ContractCategory.Expense],
};

/** 分类专属字段中文名(校验报错用) */
const FIELD_LABELS: Record<string, string> = {
    counterparty: '对方单位',
    contact_name: '联系人',
    contact_phone: '联系方式',
    prepay_amount: '预付金额',
    final_amount: '终付金额',
    total_amount: '合同总额',
    invoice_ids: '关联发票',
    end_date: '终止日期',
    invoice_requirement: '发票要求',
    planned_end_date: '预结束日',
    remind_date: '预催款日期',
    is_invoiced: '是否开票',
    remit_type: '汇款方式',
    is_invoice_received: '是否收票',
};

/** 新建响应 */
interface ContractCreateResult {
    result: number;
    msg: string;
    datas?: { contract_id: string; contract_no: string };
}

/** 修改/删除/状态变更/发票绑定响应 */
interface ContractOpResult {
    result: number;
    msg: string;
}

/** 列表条目(remind_date 供前端计算催款提醒) */
interface ContractListItem {
    contract_id: string;
    contract_no: string;
    sub_type: string | null;
    description: string;
    counterparty: string | null;
    sign_date: string;
    end_date: string | null;
    planned_end_date: string | null;
    total_amount: string | null;
    remind_date: string | null;
    contract_status: number;
    create_time: string;
}

/** 列表响应 */
interface ContractListResult {
    result: number;
    msg: string;
    datas?: { total: number; items: ContractListItem[] };
}

/** 明细行(详情返回) */
interface ContractItemRow {
    item_id: string;
    sort_order: number;
    product_name: string;
    product_code: string | null;
    sn_codes: string[] | null;
}

/** 附件文件信息(详情返回,含可预览地址) */
interface ContractAttachmentRow {
    relation_id: string;
    file_name: string;
    url: string;
}

/** 已绑发票摘要(详情返回) */
interface ContractInvoiceRow {
    invoice_id: string;
    invoice_number: string;
    invoice_date: string | null;
    total_amount: string | null;
    seller_name: string | null;
    buyer_name: string | null;
}

/** 详情数据(items/attachments/invoices 为服务端解析附加,attachments 存可预览文件信息) */
interface ContractDetailData extends Omit<ContractListItem, 'create_time'> {
    category: number;
    user_id: string;
    contact_name: string | null;
    contact_phone: string | null;
    prepay_amount: string | null;
    final_amount: string | null;
    invoice_requirement: string | null;
    is_invoiced: number | null;
    remit_type: number | null;
    is_invoice_received: number | null;
    is_electronic: number;
    is_paper: number;
    remark: string | null;
    invoice_ids: string[] | null;
    create_time: string;
    update_time: string;
    items: ContractItemRow[];
    attachments: ContractAttachmentRow[];
    invoices: ContractInvoiceRow[];
}

/** 详情原始查询行(attachments 为数据库原始ID数组,items/invoices 不在原始行中) */
type ContractDetailRaw = Omit<ContractDetailData, 'items' | 'attachments' | 'invoices'> & {
    attachments: string[] | null;
};

/** 详情响应 */
interface ContractDetailResult {
    result: number;
    msg: string;
    datas?: ContractDetailData;
}

/** 发票方向映射:分类 → 允许绑定的进销项方向(1-进项,2-销项) */
const CATEGORY_INVOICE_DIRECTION: Partial<Record<ContractCategory, number>> = {
    [ContractCategory.Income]: 2,
    [ContractCategory.Expense]: 1,
};

/** 可绑定候选发票(未被任何正常合同绑定的发票摘要) */
interface ContractUnboundInvoiceRow {
    invoice_id: string;
    invoice_number: string;
    sub_type_desc: string | null;
    total_amount: string | null;
    invoice_date: string | null;
    seller_name: string | null;
    buyer_name: string | null;
}

/** 未绑定发票列表响应(分页) */
interface ContractUnboundInvoiceListResult {
    result: number;
    msg: string;
    datas?: { total: number; items: ContractUnboundInvoiceRow[] };
}

export class ContractService {
    private contractRepository = AppDataSource.getRepository(Contract);
    private contractItemRepository = AppDataSource.getRepository(ContractItem);
    private invoiceRepository = AppDataSource.getRepository(Invoice);
    private fileRepository = AppDataSource.getRepository(MinioFile);
    private logger = getLogger('CONTRACT_SERV');

    /**
     * 新建合同(POST /contract/create)
     * - 编号 {年份}{前缀}-{4位年度序号} 在事务内按(前缀,年份)生成,从1001递增
     * - 分类专属字段归属、子类型固定枚举、必填项由服务层校验
     * - 合同明细仅收入类可传;合同状态初始为 1-执行中
     *
     * @param dto 新建参数
     */
    async create(dto: CreateContractDto): Promise<ContractCreateResult> {
        try {
            // 1. 分类规则校验(专属字段归属/子类型/必填项/明细归属)
            const invalidMsg = this.validateCategoryFields(
                dto as unknown as Record<string, unknown>,
                dto.category,
                {
                    requireCounterparty: true,
                }
            );
            if (invalidMsg) {
                return { result: 1, msg: invalidMsg };
            }

            const saved = await AppDataSource.transaction(async (manager) => {
                const contractNo = await this.generateContractNo(manager, dto.category);
                const now = new Date();
                const contract = manager.create(Contract, {
                    contract_id: v7().replace(/-/g, ''),
                    contract_no: contractNo,
                    category: dto.category,
                    sub_type: dto.sub_type ?? null,
                    description: dto.description,
                    sign_date: new Date(`${dto.sign_date}T00:00:00`),
                    user_id: dto.user_id,
                    counterparty: dto.counterparty ?? null,
                    contact_name: dto.contact_name ?? null,
                    contact_phone: dto.contact_phone ?? null,
                    prepay_amount:
                        dto.prepay_amount !== undefined ? dto.prepay_amount.toFixed(2) : null,
                    final_amount:
                        dto.final_amount !== undefined ? dto.final_amount.toFixed(2) : null,
                    total_amount:
                        dto.total_amount !== undefined ? dto.total_amount.toFixed(2) : null,
                    // 发票不在创建时绑定,统一经详情抽屉 bindInvoice 接口建立关联
                    invoice_ids: null,
                    invoice_requirement: dto.invoice_requirement ?? null,
                    end_date: dto.end_date ? new Date(`${dto.end_date}T00:00:00`) : null,
                    planned_end_date: dto.planned_end_date
                        ? new Date(`${dto.planned_end_date}T00:00:00`)
                        : null,
                    remind_date: dto.remind_date ? new Date(`${dto.remind_date}T00:00:00`) : null,
                    is_invoiced: dto.is_invoiced ?? null,
                    remit_type: dto.remit_type ?? null,
                    is_invoice_received: dto.is_invoice_received ?? null,
                    is_electronic: dto.is_electronic ?? YesNo.No,
                    is_paper: dto.is_paper ?? YesNo.No,
                    attachments: dto.attachments?.length ? dto.attachments : null,
                    remark: dto.remark ?? null,
                    contract_status: ContractBizStatus.Active,
                    status: CommonStatus.Normal,
                    create_time: now,
                    update_time: now,
                });
                await manager.save(contract);
                if (dto.category === ContractCategory.Income && dto.items?.length) {
                    await manager.save(
                        this.buildItemEntities(manager, contract.contract_id, dto.items)
                    );
                }

                this.logger.info('合同新建完成:', {
                    contract_id: contract.contract_id,
                    contract_no: contract.contract_no,
                    category: dto.category,
                });
                return contract;
            });

            await recordOperation({
                operationType: 'CONTRACT',
                operationCode: 'create_contract',
                operationDesc: `新建${CATEGORY_LABELS[dto.category as ContractCategory]}合同「${saved.contract_no}」`,
                operatorId: dto.user_id,
                targetType: 'contract',
                targetId: saved.contract_id,
                targetName: saved.contract_no,
                newValue: JSON.stringify({
                    contract_no: saved.contract_no,
                    category: dto.category,
                    sub_type: saved.sub_type,
                    description: saved.description,
                    sign_date: dto.sign_date,
                    counterparty: saved.counterparty,
                    total_amount: saved.total_amount,
                }),
            });
            return {
                result: 0,
                msg: '创建成功',
                datas: { contract_id: saved.contract_id, contract_no: saved.contract_no },
            };
        } catch (error) {
            this.logger.error('合同新建失败:', error);
            await recordOperation({
                operationType: 'CONTRACT',
                operationCode: 'create_contract',
                operationDesc: '新建合同失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            if (error instanceof BusinessError) {
                return { result: 1, msg: error.message };
            }
            return { result: 1, msg: '新建失败' };
        }
    }

    /**
     * 修改合同(POST /contract/update)
     * - 分类与编号不可改;合同状态走独立的状态变更接口,不在本接口修改
     * - 分类专属字段按合同既有分类校验归属
     * - items 传入时整单替换明细(旧行软删并写入新行,仅收入类)
     * - attachments 传入时整组替换
     *
     * @param dto 修改参数(user_id/contract_id 必填,其余可选)
     */
    async update(dto: UpdateContractDto): Promise<ContractOpResult> {
        try {
            // 1. 校验合同存在
            const contract = await this.contractRepository.findOne({
                where: { contract_id: dto.contract_id, status: CommonStatus.Normal },
            });
            if (!contract) {
                return { result: 1, msg: '合同不存在或已停用' };
            }

            // 2. 分类规则校验(按合同既有分类,不要求必填项——部分字段可被清空场景由既有值兜底)
            const invalidMsg = this.validateCategoryFields(
                dto as unknown as Record<string, unknown>,
                contract.category,
                {
                    requireCounterparty: false,
                }
            );
            if (invalidMsg) {
                return { result: 1, msg: invalidMsg };
            }

            // 3. 明细仅收入类可传
            const hasItems = dto.items !== undefined;
            if (hasItems && contract.category !== ContractCategory.Income) {
                return { result: 1, msg: '仅收入类合同可填写合同明细' };
            }

            // 4. 组装主表更新
            const contractUpdate: Partial<Contract> = { update_time: new Date() };
            if (dto.sub_type !== undefined) {
                contractUpdate.sub_type = dto.sub_type ?? null;
            }
            if (dto.description !== undefined) {
                contractUpdate.description = dto.description;
            }
            if (dto.sign_date !== undefined) {
                contractUpdate.sign_date = new Date(`${dto.sign_date}T00:00:00`);
            }
            if (dto.counterparty !== undefined) {
                contractUpdate.counterparty = dto.counterparty ?? null;
            }
            if (dto.contact_name !== undefined) {
                contractUpdate.contact_name = dto.contact_name ?? null;
            }
            if (dto.contact_phone !== undefined) {
                contractUpdate.contact_phone = dto.contact_phone ?? null;
            }
            if (dto.prepay_amount !== undefined) {
                contractUpdate.prepay_amount = dto.prepay_amount.toFixed(2);
            }
            if (dto.final_amount !== undefined) {
                contractUpdate.final_amount = dto.final_amount.toFixed(2);
            }
            if (dto.total_amount !== undefined) {
                contractUpdate.total_amount = dto.total_amount.toFixed(2);
            }
            if (dto.invoice_requirement !== undefined) {
                contractUpdate.invoice_requirement = dto.invoice_requirement ?? null;
            }
            if (dto.end_date !== undefined) {
                contractUpdate.end_date = dto.end_date
                    ? new Date(`${dto.end_date}T00:00:00`)
                    : null;
            }
            if (dto.planned_end_date !== undefined) {
                contractUpdate.planned_end_date = dto.planned_end_date
                    ? new Date(`${dto.planned_end_date}T00:00:00`)
                    : null;
            }
            if (dto.remind_date !== undefined) {
                contractUpdate.remind_date = dto.remind_date
                    ? new Date(`${dto.remind_date}T00:00:00`)
                    : null;
            }
            if (dto.is_invoiced !== undefined) {
                contractUpdate.is_invoiced = dto.is_invoiced;
            }
            if (dto.remit_type !== undefined) {
                contractUpdate.remit_type = dto.remit_type;
            }
            if (dto.is_invoice_received !== undefined) {
                contractUpdate.is_invoice_received = dto.is_invoice_received;
            }
            if (dto.is_electronic !== undefined) {
                contractUpdate.is_electronic = dto.is_electronic;
            }
            if (dto.is_paper !== undefined) {
                contractUpdate.is_paper = dto.is_paper;
            }
            if (dto.attachments !== undefined) {
                contractUpdate.attachments = dto.attachments.length ? dto.attachments : null;
            }
            if (dto.remark !== undefined) {
                contractUpdate.remark = dto.remark ?? null;
            }

            await AppDataSource.transaction(async (manager) => {
                await manager.update(
                    Contract,
                    { contract_id: contract.contract_id },
                    contractUpdate
                );
                if (hasItems) {
                    // 旧行软删,再写入新行,保持明细历史可追溯
                    await manager.update(
                        ContractItem,
                        { contract_id: contract.contract_id, status: CommonStatus.Normal },
                        { status: CommonStatus.Disabled, update_time: new Date() }
                    );
                    await manager.save(
                        this.buildItemEntities(manager, contract.contract_id, dto.items!)
                    );
                }
            });
            this.logger.info('合同修改完成:', { contract_id: dto.contract_id });

            await recordOperation({
                operationType: 'CONTRACT',
                operationCode: 'update_contract',
                operationDesc: `修改合同「${contract.contract_no}」`,
                operatorId: dto.user_id,
                targetType: 'contract',
                targetId: contract.contract_id,
                targetName: contract.contract_no,
                oldValue: JSON.stringify({
                    sub_type: contract.sub_type,
                    description: contract.description,
                    sign_date: contract.sign_date,
                    counterparty: contract.counterparty,
                    total_amount: contract.total_amount,
                }),
                newValue: JSON.stringify({
                    sub_type: contractUpdate.sub_type ?? contract.sub_type,
                    description: contractUpdate.description ?? contract.description,
                    sign_date: dto.sign_date ?? contract.sign_date,
                    counterparty: contractUpdate.counterparty ?? contract.counterparty,
                    total_amount: contractUpdate.total_amount ?? contract.total_amount,
                    items_replaced: hasItems,
                    attachments_replaced: dto.attachments !== undefined,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('合同修改失败:', error);
            await recordOperation({
                operationType: 'CONTRACT',
                operationCode: 'update_contract',
                operationDesc: '修改合同失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.contract_id,
            });
            return { result: 1, msg: '修改失败' };
        }
    }

    /**
     * 分页查询合同列表(GET /contract/list)
     * - 只查正常状态(status=1),分类必传(前端五个分类页面各自固定传入)
     * - 支持筛选:合同状态(执行中/已终止)、关键字(编号/对方单位/描述模糊)
     * - 按签订日期降序,同日期按创建时间降序
     *
     * @param dto 分页与筛选参数
     */
    async list(dto: ListContractDto): Promise<ContractListResult> {
        try {
            const queryBuilder = this.contractRepository
                .createQueryBuilder('contract')
                .select([
                    'contract.contract_id AS contract_id',
                    'contract.contract_no AS contract_no',
                    'contract.sub_type AS sub_type',
                    'contract.description AS description',
                    'contract.counterparty AS counterparty',
                    "to_char(contract.sign_date, 'YYYY-MM-DD') AS sign_date",
                    "to_char(contract.end_date, 'YYYY-MM-DD') AS end_date",
                    "to_char(contract.planned_end_date, 'YYYY-MM-DD') AS planned_end_date",
                    'contract.total_amount AS total_amount',
                    "to_char(contract.remind_date, 'YYYY-MM-DD') AS remind_date",
                    'contract.contract_status AS contract_status',
                    "to_char(contract.create_time, 'YYYY-MM-DD HH24:MI:SS') AS create_time",
                ])
                .where('contract.status = :status AND contract.category = :category', {
                    status: CommonStatus.Normal,
                    category: dto.category,
                });

            if (dto.contract_status) {
                queryBuilder.andWhere('contract.contract_status = :contractStatus', {
                    contractStatus: dto.contract_status,
                });
            }
            if (dto.keyword) {
                queryBuilder.andWhere(
                    '(contract.contract_no LIKE :keyword OR contract.counterparty LIKE :keyword OR contract.description LIKE :keyword)',
                    {
                        keyword: `%${dto.keyword}%`,
                    }
                );
            }

            const start = (dto.pageIndex - 1) * dto.pageSize;
            const total = await queryBuilder.getCount();
            const items = await queryBuilder
                .orderBy('contract.sign_date', 'DESC')
                .addOrderBy('contract.create_time', 'DESC')
                .limit(dto.pageSize)
                .offset(start)
                .getRawMany<ContractListItem>();

            return { result: 0, msg: 'success', datas: { total, items } };
        } catch (error) {
            this.logger.error('查询合同列表失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 查询合同详情(GET /contract/detail)
     * - 只查正常状态(status=1),不存在或已停用返回「合同不存在」
     * - 返回主表全部业务字段;收入类附带明细行;附件转为可预览地址;
     *   已绑发票返回摘要(按绑定顺序)
     *
     * @param dto 合同ID
     */
    async detail(dto: ContractIdDto): Promise<ContractDetailResult> {
        try {
            const row = await this.contractRepository
                .createQueryBuilder('contract')
                .select([
                    'contract.contract_id AS contract_id',
                    'contract.contract_no AS contract_no',
                    'contract.category AS category',
                    'contract.sub_type AS sub_type',
                    'contract.description AS description',
                    'contract.sign_date AS sign_date',
                    'contract.end_date AS end_date',
                    'contract.planned_end_date AS planned_end_date',
                    'contract.remind_date AS remind_date',
                    'contract.counterparty AS counterparty',
                    'contract.contact_name AS contact_name',
                    'contract.contact_phone AS contact_phone',
                    'contract.prepay_amount AS prepay_amount',
                    'contract.final_amount AS final_amount',
                    'contract.total_amount AS total_amount',
                    'contract.invoice_requirement AS invoice_requirement',
                    'contract.is_invoiced AS is_invoiced',
                    'contract.remit_type AS remit_type',
                    'contract.is_invoice_received AS is_invoice_received',
                    'contract.is_electronic AS is_electronic',
                    'contract.is_paper AS is_paper',
                    'contract.attachments AS attachments',
                    'contract.invoice_ids AS invoice_ids',
                    'contract.remark AS remark',
                    'contract.contract_status AS contract_status',
                    'contract.user_id AS user_id',
                    "to_char(contract.create_time, 'YYYY-MM-DD HH24:MI:SS') AS create_time",
                    "to_char(contract.update_time, 'YYYY-MM-DD HH24:MI:SS') AS update_time",
                ])
                .where('contract.contract_id = :contractId AND contract.status = :status', {
                    contractId: dto.contract_id,
                    status: CommonStatus.Normal,
                })
                .getRawOne<ContractDetailRaw>();

            if (!row) {
                return { result: 1, msg: '合同不存在' };
            }
            // date 列原生查询返回 Date 对象,统一日期为 YYYY-MM-DD
            row.sign_date = dayjs(row.sign_date).format('YYYY-MM-DD');
            row.end_date = row.end_date ? dayjs(row.end_date).format('YYYY-MM-DD') : null;
            row.planned_end_date = row.planned_end_date
                ? dayjs(row.planned_end_date).format('YYYY-MM-DD')
                : null;
            row.remind_date = row.remind_date ? dayjs(row.remind_date).format('YYYY-MM-DD') : null;

            // 收入类附带明细行
            let items: ContractItemRow[] = [];
            if (row.category === ContractCategory.Income) {
                items = await this.contractItemRepository.find({
                    where: { contract_id: dto.contract_id, status: CommonStatus.Normal },
                    order: { sort_order: 'ASC' },
                    select: ['item_id', 'sort_order', 'product_name', 'product_code', 'sn_codes'],
                });
            }

            // 附件转可预览地址
            const attachments = await this.resolveAttachments(row.attachments);

            // 已绑发票摘要(按绑定顺序返回)
            const invoices = await this.loadInvoiceSummaries(row.invoice_ids);

            return { result: 0, msg: 'success', datas: { ...row, items, attachments, invoices } };
        } catch (error) {
            this.logger.error('查询合同详情失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 删除合同(POST /contract/delete)
     * - 软删除:status 置为2(停用),不再出现在列表/详情中;已绑发票关联随数据保留,不回收发票
     *
     * @param dto 合同ID与操作人
     */
    async delete(dto: DeleteContractDto): Promise<ContractOpResult> {
        try {
            const contract = await this.contractRepository.findOne({
                where: { contract_id: dto.contract_id, status: CommonStatus.Normal },
            });
            if (!contract) {
                return { result: 1, msg: '合同不存在或已停用' };
            }

            await this.contractRepository.update(
                { contract_id: dto.contract_id },
                { status: CommonStatus.Disabled, update_time: new Date() }
            );
            this.logger.info('合同删除完成:', {
                contract_id: dto.contract_id,
                contract_no: contract.contract_no,
            });

            await recordOperation({
                operationType: 'CONTRACT',
                operationCode: 'delete_contract',
                operationDesc: `删除合同「${contract.contract_no}」`,
                operatorId: dto.user_id,
                targetType: 'contract',
                targetId: contract.contract_id,
                targetName: contract.contract_no,
                oldValue: JSON.stringify({
                    contract_no: contract.contract_no,
                    category: contract.category,
                    description: contract.description,
                    counterparty: contract.counterparty,
                    contract_status: contract.contract_status,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('合同删除失败:', error);
            await recordOperation({
                operationType: 'CONTRACT',
                operationCode: 'delete_contract',
                operationDesc: '删除合同失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.contract_id,
            });
            return { result: 1, msg: '删除失败' };
        }
    }

    /**
     * 合同状态变更(POST /contract/updateStatus)
     * - 执行中/已终止 间手动切换,传入相同状态幂等成功
     *
     * @param dto 合同ID、目标状态与操作人
     */
    async updateStatus(dto: UpdateContractStatusDto): Promise<ContractOpResult> {
        try {
            const contract = await this.contractRepository.findOne({
                where: { contract_id: dto.contract_id, status: CommonStatus.Normal },
            });
            if (!contract) {
                return { result: 1, msg: '合同不存在或已停用' };
            }

            // 相同状态幂等成功
            if (contract.contract_status === dto.contract_status) {
                return { result: 0, msg: 'success' };
            }

            await this.contractRepository.update(
                { contract_id: contract.contract_id },
                { contract_status: dto.contract_status, update_time: new Date() }
            );
            this.logger.info('合同状态变更完成:', {
                contract_id: contract.contract_id,
                contract_status: dto.contract_status,
            });

            const fromLabel = CONTRACT_STATUS_LABELS[contract.contract_status as ContractBizStatus];
            const toLabel = CONTRACT_STATUS_LABELS[dto.contract_status as ContractBizStatus];
            await recordOperation({
                operationType: 'CONTRACT',
                operationCode: 'update_contract_status',
                operationDesc: `合同「${contract.contract_no}」状态由${fromLabel}变更为${toLabel}`,
                operatorId: dto.user_id,
                targetType: 'contract',
                targetId: contract.contract_id,
                targetName: contract.contract_no,
                oldValue: JSON.stringify({ contract_status: contract.contract_status }),
                newValue: JSON.stringify({ contract_status: dto.contract_status }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('合同状态变更失败:', error);
            await recordOperation({
                operationType: 'CONTRACT',
                operationCode: 'update_contract_status',
                operationDesc: '合同状态变更失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.contract_id,
            });
            return { result: 1, msg: '操作失败' };
        }
    }

    /**
     * 绑定发票(POST /contract/bindInvoice)
     * - 收入合同只可绑销项发票、支出合同只可绑进项发票;人力/资产/其他不支持
     * - 纯引用:只写合同侧 invoice_ids 数组,不改动发票任何自身状态
     * - 已绑定的发票幂等跳过;全部已绑定时提示无需重复绑定
     *
     * @param dto 合同ID、待绑定发票ID数组与操作人
     */
    async bindInvoices(dto: BindContractInvoiceDto): Promise<ContractOpResult> {
        try {
            const contract = await this.contractRepository.findOne({
                where: { contract_id: dto.contract_id, status: CommonStatus.Normal },
            });
            if (!contract) {
                return { result: 1, msg: '合同不存在或已停用' };
            }
            if (!(contract.category in CATEGORY_INVOICE_DIRECTION)) {
                return { result: 1, msg: '该分类合同不支持关联发票' };
            }

            // 同一发票至多被一个合同绑定,已被其他正常合同绑定的拦截
            const conflictMsg = await this.checkInvoiceBoundElsewhere(
                contract.contract_id,
                dto.invoice_ids
            );
            if (conflictMsg) {
                return { result: 1, msg: conflictMsg };
            }

            const invalidMsg = await this.validateInvoiceBinding(
                contract.category as ContractCategory,
                dto.invoice_ids
            );
            if (invalidMsg) {
                return { result: 1, msg: invalidMsg };
            }

            // 合并去重(既有数组为 null 视为空)
            const existing = contract.invoice_ids ?? [];
            const merged = [...existing];
            let added = 0;
            for (const id of dto.invoice_ids) {
                if (!merged.includes(id)) {
                    merged.push(id);
                    added += 1;
                }
            }
            if (added === 0) {
                return { result: 0, msg: '所选发票均已绑定' };
            }

            await this.contractRepository.update(
                { contract_id: contract.contract_id },
                { invoice_ids: merged, update_time: new Date() }
            );
            this.logger.info('合同绑定发票完成:', {
                contract_id: contract.contract_id,
                added,
                total: merged.length,
            });

            await recordOperation({
                operationType: 'CONTRACT',
                operationCode: 'bind_contract_invoice',
                operationDesc: `合同「${contract.contract_no}」绑定${added}张发票`,
                operatorId: dto.user_id,
                targetType: 'contract',
                targetId: contract.contract_id,
                targetName: contract.contract_no,
                oldValue: JSON.stringify({ invoice_ids: existing }),
                newValue: JSON.stringify({ invoice_ids: merged }),
            });
            return { result: 0, msg: '绑定成功' };
        } catch (error) {
            this.logger.error('合同绑定发票失败:', error);
            await recordOperation({
                operationType: 'CONTRACT',
                operationCode: 'bind_contract_invoice',
                operationDesc: '合同绑定发票失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.contract_id,
            });
            return { result: 1, msg: '绑定失败' };
        }
    }

    /**
     * 解绑发票(POST /contract/unbindInvoice)
     * - 从合同移除指定发票关联;未绑定的ID幂等跳过
     *
     * @param dto 合同ID、待解绑发票ID数组与操作人
     */
    async unbindInvoices(dto: UnbindContractInvoiceDto): Promise<ContractOpResult> {
        try {
            const contract = await this.contractRepository.findOne({
                where: { contract_id: dto.contract_id, status: CommonStatus.Normal },
            });
            if (!contract) {
                return { result: 1, msg: '合同不存在或已停用' };
            }

            const existing = contract.invoice_ids ?? [];
            const remaining = existing.filter((id) => !dto.invoice_ids.includes(id));
            if (remaining.length === existing.length) {
                return { result: 0, msg: '所选发票均未绑定' };
            }

            await this.contractRepository.update(
                { contract_id: contract.contract_id },
                { invoice_ids: remaining.length ? remaining : null, update_time: new Date() }
            );
            this.logger.info('合同解绑发票完成:', {
                contract_id: contract.contract_id,
                removed: existing.length - remaining.length,
            });

            await recordOperation({
                operationType: 'CONTRACT',
                operationCode: 'unbind_contract_invoice',
                operationDesc: `合同「${contract.contract_no}」解绑${existing.length - remaining.length}张发票`,
                operatorId: dto.user_id,
                targetType: 'contract',
                targetId: contract.contract_id,
                targetName: contract.contract_no,
                oldValue: JSON.stringify({ invoice_ids: existing }),
                newValue: JSON.stringify({ invoice_ids: remaining }),
            });
            return { result: 0, msg: '解绑成功' };
        } catch (error) {
            this.logger.error('合同解绑发票失败:', error);
            await recordOperation({
                operationType: 'CONTRACT',
                operationCode: 'unbind_contract_invoice',
                operationDesc: '合同解绑发票失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.contract_id,
            });
            return { result: 1, msg: '解绑失败' };
        }
    }

    /**
     * 分页查询未绑定合同的可关联发票列表(GET /contract/unboundInvoiceList)
     * - 收入类查销项、支出类查进项;排除已被任何正常合同绑定的发票(含本合同,解绑后重新出现)
     * - 支持关键字(发票号码/销售方/购买方模糊);人力/资产/其他分类不支持关联发票,返回错误
     *
     * @param dto 分页参数与合同分类(决定进销项方向)、可选关键字
     */
    async listUnboundInvoices(
        dto: ListUnboundContractInvoiceDto
    ): Promise<ContractUnboundInvoiceListResult> {
        try {
            const direction = CATEGORY_INVOICE_DIRECTION[dto.category as ContractCategory];
            if (!direction) {
                return { result: 1, msg: '该分类合同不支持关联发票' };
            }

            const queryBuilder = this.invoiceRepository
                .createQueryBuilder('inv')
                .select([
                    'inv.invoice_id AS invoice_id',
                    'inv.invoice_number AS invoice_number',
                    'inv.sub_type_desc AS sub_type_desc',
                    'inv.total_amount AS total_amount',
                    "to_char(inv.invoice_date, 'YYYY-MM-DD') AS invoice_date",
                    'inv.seller_name AS seller_name',
                    'inv.buyer_name AS buyer_name',
                ])
                .where('inv.status = :status AND inv.invoice_direction = :direction', {
                    status: CommonStatus.Normal,
                    direction,
                })
                .andWhere(
                    `inv.invoice_id NOT IN (
                        SELECT unnest(c.invoice_ids)
                        FROM inventory.contract c
                        WHERE c.status = :contractStatus AND c.invoice_ids IS NOT NULL
                    )`,
                    { contractStatus: CommonStatus.Normal }
                );

            if (dto.keyword) {
                queryBuilder.andWhere(
                    '(inv.invoice_number LIKE :keyword OR inv.seller_name LIKE :keyword OR inv.buyer_name LIKE :keyword)',
                    {
                        keyword: `%${dto.keyword}%`,
                    }
                );
            }

            const start = (dto.pageIndex - 1) * dto.pageSize;
            const total = await queryBuilder.getCount();
            const items = await queryBuilder
                .orderBy('inv.create_time', 'DESC')
                .limit(dto.pageSize)
                .offset(start)
                .getRawMany<ContractUnboundInvoiceRow>();

            return { result: 0, msg: 'success', datas: { total, items } };
        } catch (error) {
            this.logger.error('查询未绑定发票列表失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 分类规则校验:专属字段归属、子类型固定枚举、收入/支出对方单位必填、明细归属
     *
     * @param dto DTO 平铺为键值对(仅检查传入的字段)
     * @param category 目标分类
     * @param options requireCounterparty-是否强制收入/支出必填对方单位(创建时必填,修改时由既有值兜底)
     * @returns 校验不通过的消息,通过返回 null
     */
    private validateCategoryFields(
        dto: Record<string, unknown>,
        category: number,
        options: { requireCounterparty: boolean }
    ): string | null {
        // 1. 分类专属字段归属
        for (const [field, scopes] of Object.entries(CATEGORY_FIELD_SCOPES)) {
            if (dto[field] !== undefined && !scopes.includes(category)) {
                return `「${FIELD_LABELS[field]}」仅${scopes
                    .map((c) => CATEGORY_LABELS[c])
                    .join('/')}类合同可填写`;
            }
        }

        // 2. 子类型须为该分类固定枚举选项
        const subType = dto.sub_type as string | undefined;
        if (subType && !CONTRACT_SUB_TYPES[category as ContractCategory]?.includes(subType)) {
            return '子类型不在该分类的固定选项内';
        }

        // 3. 收入/支出必填对方单位
        if (options.requireCounterparty) {
            const isBizCategory =
                category === ContractCategory.Income || category === ContractCategory.Expense;
            if (isBizCategory && !String(dto.counterparty ?? '').trim()) {
                return `${CATEGORY_LABELS[category as ContractCategory]}类合同必须填写对方单位`;
            }
        }

        // 4. 合同明细仅收入类可传
        const items = dto.items as ContractItemDto[] | undefined;
        if (items?.length && category !== ContractCategory.Income) {
            return '仅收入类合同可填写合同明细';
        }

        return null;
    }

    /**
     * 校验发票是否已被其他正常合同绑定(同一发票至多被一个合同绑定)
     * 合同表量级小,直接取全量绑定关系在内存中比对
     *
     * @param contractId 本合同ID(排除自身,重新绑定/追加绑定不受影响)
     * @param invoiceIds 待绑定的发票ID数组
     * @returns 有冲突返回错误消息,通过返回 null
     */
    private async checkInvoiceBoundElsewhere(
        contractId: string,
        invoiceIds: string[]
    ): Promise<string | null> {
        const contracts = await this.contractRepository.find({
            where: { status: CommonStatus.Normal },
            select: ['contract_id', 'invoice_ids'],
        });
        const boundElsewhere = new Set(
            contracts
                .filter((c) => c.contract_id !== contractId)
                .flatMap((c) => c.invoice_ids ?? [])
        );
        const conflictCount = invoiceIds.filter((id) => boundElsewhere.has(id)).length;
        if (conflictCount > 0) {
            return '部分发票已被其他合同绑定';
        }
        return null;
    }

    /**
     * 发票绑定校验:发票存在且正常、方向与合同分类匹配(收入→销项,支出→进项)
     *
     * @param category 合同分类
     * @param invoiceIds 待绑定的发票ID数组
     * @returns 校验不通过的消息,通过返回 null
     */
    private async validateInvoiceBinding(
        category: ContractCategory,
        invoiceIds: string[]
    ): Promise<string | null> {
        const expectDirection = CATEGORY_INVOICE_DIRECTION[category];
        if (!expectDirection) {
            return '该分类合同不支持关联发票';
        }

        const invoices = await this.invoiceRepository.find({
            where: { invoice_id: In(invoiceIds), status: CommonStatus.Normal },
            select: ['invoice_id', 'invoice_direction'],
        });
        if (invoices.length !== new Set(invoiceIds).size) {
            return '部分发票不存在或已停用';
        }
        const mismatch = invoices.filter((inv) => inv.invoice_direction !== expectDirection).length;
        if (mismatch > 0) {
            const directionLabel = expectDirection === 2 ? '销项' : '进项';
            return `${CATEGORY_LABELS[category]}类合同只能关联${directionLabel}发票`;
        }
        return null;
    }

    /**
     * 生成合同编号:{年份}{前缀}-{4位年度序号}(如2026SR-1001)
     * - 取同年前缀下最大序号递增,跨年自动重置;单年度上限9999
     * - 须在事务内调用,并发唯一冲突由数据库唯一约束兜底
     *
     * @param manager 事务管理器
     * @param category 合同分类(决定前缀)
     */
    private async generateContractNo(
        manager: EntityManager,
        category: ContractCategory
    ): Promise<string> {
        const year = dayjs().format('YYYY');
        const prefix = CONTRACT_NO_PREFIX[category];
        const result = await manager
            .createQueryBuilder(Contract, 'contract')
            .select('MAX(SUBSTRING(contract.contract_no, 8)::INTEGER)', 'maxNum')
            .where('contract.contract_no ~ :pattern', { pattern: `^[0-9]{4}${prefix}-[0-9]{4}$` })
            .andWhere('SUBSTRING(contract.contract_no, 1, 4) = :year', { year })
            .getRawOne();

        // 无存量时基数取1000,保证首号为1001起
        const nextNum = (Number(result?.maxNum) || 1000) + 1;
        if (nextNum > 9999) {
            throw new BusinessError(9000, '合同编号已达年度上限');
        }
        return `${year}${prefix}-${String(nextNum).padStart(4, '0')}`;
    }

    /**
     * 构建合同明细行实体
     *
     * @param manager 事务管理器
     * @param contractId 所属合同ID
     * @param items 合同明细DTO
     */
    private buildItemEntities(
        manager: EntityManager,
        contractId: string,
        items: ContractItemDto[]
    ): ContractItem[] {
        const now = new Date();
        return items.map((item, index) =>
            manager.create(ContractItem, {
                item_id: v7().replace(/-/g, ''),
                contract_id: contractId,
                sort_order: index,
                product_name: item.product_name,
                product_code: item.product_code ?? null,
                sn_codes: item.sn_codes?.length ? item.sn_codes : null,
                status: CommonStatus.Normal,
                create_time: now,
                update_time: now,
            })
        );
    }

    /**
     * 附件ID解析为可预览的文件信息(地址/原始文件名);失效ID静默跳过
     *
     * @param relationIds 附件文件ID数组
     */
    private async resolveAttachments(
        relationIds: string[] | null
    ): Promise<ContractAttachmentRow[]> {
        if (!relationIds?.length) {
            return [];
        }
        const files = await this.fileRepository.find({
            where: { relation_id: In(relationIds) },
            select: ['relation_id', 'object_name', 'original_name'],
        });
        const fileMap = new Map(files.map((file) => [file.relation_id, file]));
        return relationIds
            .filter((id) => fileMap.has(id))
            .map((id) => {
                const file = fileMap.get(id)!;
                return {
                    relation_id: file.relation_id,
                    file_name: file.original_name,
                    url: generateFileUrl(file.object_name),
                };
            });
    }

    /**
     * 已绑发票摘要,按合同绑定顺序返回;已停用/删除的发票静默跳过
     *
     * @param invoiceIds 合同绑定的发票ID数组
     */
    private async loadInvoiceSummaries(invoiceIds: string[] | null): Promise<ContractInvoiceRow[]> {
        if (!invoiceIds?.length) {
            return [];
        }
        const rows = await this.invoiceRepository
            .createQueryBuilder('inv')
            .select([
                'inv.invoice_id AS invoice_id',
                'inv.invoice_number AS invoice_number',
                "to_char(inv.invoice_date, 'YYYY-MM-DD') AS invoice_date",
                'inv.total_amount AS total_amount',
                'inv.seller_name AS seller_name',
                'inv.buyer_name AS buyer_name',
            ])
            .where('inv.invoice_id IN (:...ids) AND inv.status = :status', {
                ids: invoiceIds,
                status: CommonStatus.Normal,
            })
            .getRawMany<ContractInvoiceRow>();
        const rowMap = new Map(rows.map((row) => [row.invoice_id, row]));
        return invoiceIds.filter((id) => rowMap.has(id)).map((id) => rowMap.get(id)!);
    }
}
