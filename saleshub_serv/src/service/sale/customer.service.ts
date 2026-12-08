import { v7 } from 'uuid';
import { AppDataSource } from '../../config/database.config';
import { Customer } from '../../entity/customer.entity';
import {
    CreateCustomerDto,
    ListCustomerDto,
    UpdateCustomerDto,
    UpdateCustomerStatusDto,
} from '../../dto/customer.dto';
import { getLogger } from '../../utils/logger.util';
import { recordOperation } from '../log';
import { CommonStatus } from '../../interfaces/common.enum';

/** 新建/修改/停用启用响应 */
interface CustomerOpResult {
    result: number;
    msg: string;
    datas?: { customer_id: string };
}

/** 列表条目 */
interface CustomerListItem {
    customer_id: string;
    customer_name: string;
    contact_name: string;
    contact_phone: string;
    address: string | null;
    remark: string | null;
    status: number;
    create_time: string;
}

/** 列表响应 */
interface CustomerListResult {
    result: number;
    msg: string;
    datas?: { total: number; items: CustomerListItem[] };
}

export class CustomerService {
    private customerRepository = AppDataSource.getRepository(Customer);
    private logger = getLogger('CUSTOMER_SERV');

    /**
     * 客户名称是否已被占用
     * - 含停用客户:停用记录仍占名,避免同名档案并存
     *
     * @param customerName 待检查的客户名称
     */
    private async isNameTaken(customerName: string): Promise<boolean> {
        const existing = await this.customerRepository.findOne({
            where: { customer_name: customerName },
            select: ['customer_id'],
        });
        return existing !== null;
    }

    /**
     * 新建客户档案(POST /customer/create)
     * - 客户档案是报价单等销售单据的客户主数据,单据以快照冗余客户信息
     * - 客户名称全局唯一,重名(含停用)返回错误
     *
     * @param dto 新建参数
     */
    async create(dto: CreateCustomerDto): Promise<CustomerOpResult> {
        try {
            if (await this.isNameTaken(dto.customer_name)) {
                return { result: 1, msg: '客户名称已存在' };
            }

            const now = new Date();
            const customer = this.customerRepository.create({
                customer_id: v7().replace(/-/g, ''),
                customer_name: dto.customer_name,
                contact_name: dto.contact_name,
                contact_phone: dto.contact_phone,
                address: dto.address ?? null,
                remark: dto.remark ?? null,
                status: CommonStatus.Normal,
                create_time: now,
                update_time: now,
            });
            await this.customerRepository.save(customer);
            this.logger.info('客户档案新建完成:', {
                customer_id: customer.customer_id,
                customer_name: customer.customer_name,
            });

            await recordOperation({
                operationType: 'CUSTOMER',
                operationCode: 'create_customer',
                operationDesc: `新建客户「${customer.customer_name}」`,
                targetType: 'customer',
                targetId: customer.customer_id,
                targetName: customer.customer_name,
                newValue: JSON.stringify({
                    customer_name: dto.customer_name,
                    contact_name: dto.contact_name,
                    contact_phone: dto.contact_phone,
                }),
            });
            return {
                result: 0,
                msg: '创建成功',
                datas: { customer_id: customer.customer_id },
            };
        } catch (error) {
            this.logger.error('客户档案新建失败:', error);
            await recordOperation({
                operationType: 'CUSTOMER',
                operationCode: 'create_customer',
                operationDesc: '新建客户失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
            });
            return { result: 1, msg: '新建失败' };
        }
    }

    /**
     * 修改客户档案(POST /customer/update)
     * - 仅正常状态客户可修改;仅更新传入字段
     * - 改名时客户名称全局唯一,与其他档案(含停用)重名返回错误
     * - 已被报价单引用的客户修改后,历史报价单快照不受影响
     *
     * @param dto 修改参数(customer_id 必填,其余可选)
     */
    async update(dto: UpdateCustomerDto): Promise<CustomerOpResult> {
        try {
            const customer = await this.customerRepository.findOne({
                where: { customer_id: dto.customer_id, status: CommonStatus.Normal },
            });
            if (!customer) {
                return { result: 1, msg: '客户档案不存在或已停用' };
            }

            const nextName = dto.customer_name ?? customer.customer_name;
            if (nextName !== customer.customer_name && (await this.isNameTaken(nextName))) {
                return { result: 1, msg: '客户名称已存在' };
            }

            await this.customerRepository.update(
                { customer_id: dto.customer_id },
                {
                    customer_name: dto.customer_name ?? customer.customer_name,
                    contact_name: dto.contact_name ?? customer.contact_name,
                    contact_phone: dto.contact_phone ?? customer.contact_phone,
                    address: dto.address ?? customer.address,
                    remark: dto.remark ?? customer.remark,
                    update_time: new Date(),
                }
            );
            this.logger.info('客户档案修改完成:', { customer_id: dto.customer_id });

            await recordOperation({
                operationType: 'CUSTOMER',
                operationCode: 'update_customer',
                operationDesc: `修改客户「${customer.customer_name}」`,
                targetType: 'customer',
                targetId: customer.customer_id,
                targetName: customer.customer_name,
                oldValue: JSON.stringify({
                    customer_name: customer.customer_name,
                    contact_name: customer.contact_name,
                    contact_phone: customer.contact_phone,
                    address: customer.address,
                    remark: customer.remark,
                }),
                newValue: JSON.stringify({
                    customer_name: dto.customer_name ?? customer.customer_name,
                    contact_name: dto.contact_name ?? customer.contact_name,
                    contact_phone: dto.contact_phone ?? customer.contact_phone,
                    address: dto.address ?? customer.address,
                    remark: dto.remark ?? customer.remark,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('客户档案修改失败:', error);
            await recordOperation({
                operationType: 'CUSTOMER',
                operationCode: 'update_customer',
                operationDesc: '修改客户失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.customer_id,
            });
            return { result: 1, msg: '修改失败' };
        }
    }

    /**
     * 分页查询客户档案列表(GET /customer/list)
     * - 默认只查正常状态(status=1);status=2 查停用列表(配合前端「显示已停用」开关)
     * - 支持关键字(客户名称/联系方式模糊匹配),按创建时间降序
     *
     * @param dto 分页与筛选参数
     */
    async list(dto: ListCustomerDto): Promise<CustomerListResult> {
        try {
            const queryBuilder = this.customerRepository
                .createQueryBuilder('customer')
                .select([
                    'customer.customer_id AS customer_id',
                    'customer.customer_name AS customer_name',
                    'customer.contact_name AS contact_name',
                    'customer.contact_phone AS contact_phone',
                    'customer.address AS address',
                    'customer.remark AS remark',
                    'customer.status AS status',
                    "to_char(customer.create_time, 'YYYY-MM-DD HH24:MI:SS') AS create_time",
                ])
                .where('customer.status = :status', { status: dto.status ?? CommonStatus.Normal });

            if (dto.keyword) {
                queryBuilder.andWhere(
                    '(customer.customer_name LIKE :keyword OR customer.contact_phone LIKE :keyword)',
                    {
                        keyword: `%${dto.keyword}%`,
                    }
                );
            }

            const start = (dto.pageIndex - 1) * dto.pageSize;
            const total = await queryBuilder.getCount();
            const items = await queryBuilder
                .orderBy('customer.create_time', 'DESC')
                .limit(dto.pageSize)
                .offset(start)
                .getRawMany<CustomerListItem>();

            return { result: 0, msg: 'success', datas: { total, items } };
        } catch (error) {
            this.logger.error('查询客户档案列表失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 客户档案停用/启用(POST /customer/updateStatus)
     * - 无物理删除:停用后不出现在新建报价单的客户下拉中
     * - 停用状态客户也可被查到(恢复用),重复设置同状态幂等成功
     *
     * @param dto 客户ID与目标状态
     */
    async updateStatus(dto: UpdateCustomerStatusDto): Promise<CustomerOpResult> {
        try {
            // 停用与启用都要求客户存在(不区分状态),不存在才报错
            const customer = await this.customerRepository.findOne({
                where: { customer_id: dto.customer_id },
            });
            if (!customer) {
                return { result: 1, msg: '客户档案不存在' };
            }
            if (customer.status === dto.status) {
                return { result: 0, msg: 'success' };
            }

            await this.customerRepository.update(
                { customer_id: dto.customer_id },
                { status: dto.status, update_time: new Date() }
            );
            this.logger.info('客户档案状态变更完成:', {
                customer_id: dto.customer_id,
                status: dto.status,
            });

            await recordOperation({
                operationType: 'CUSTOMER',
                operationCode: 'update_customer_status',
                operationDesc:
                    dto.status === CommonStatus.Disabled
                        ? `停用客户「${customer.customer_name}」`
                        : `启用客户「${customer.customer_name}」`,
                targetType: 'customer',
                targetId: customer.customer_id,
                targetName: customer.customer_name,
                oldValue: JSON.stringify({ status: customer.status }),
                newValue: JSON.stringify({ status: dto.status }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('客户档案状态变更失败:', error);
            await recordOperation({
                operationType: 'CUSTOMER',
                operationCode: 'update_customer_status',
                operationDesc: '客户状态变更失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.customer_id,
            });
            return { result: 1, msg: '操作失败' };
        }
    }
}
