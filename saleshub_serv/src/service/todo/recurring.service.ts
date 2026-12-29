import dayjs, { Dayjs } from 'dayjs';
import { EntityManager, In } from 'typeorm';
import { v7 } from 'uuid';
import { AppDataSource } from '../../config/database.config';
import { RecurringTodo, RecurringTodoExecutor } from '../../entity/recurringTodo.entity';
import { Todo, TodoExecutor } from '../../entity/todo.entity';
import { TodoType } from '../../entity/todoType.entity';
import {
    CreateRecurringTodoDto,
    ListRecurringTodoDto,
    RecurringIdDto,
    SetRecurringStatusDto,
    UpdateRecurringTodoDto,
} from '../../dto/recurringTodo.dto';
import { getLogger } from '../../utils/logger.util';
import { BusinessError } from '../../utils/error.util';
import { recordOperation } from '../log';
import { checkAdmin } from '../common';
import { CommonStatus, YesNo } from '../../interfaces/common.enum';
import { RecurringCycleType } from '../../interfaces/recurringTodo.enum';
import { TodoPriority } from '../../interfaces/todo.enum';

/** 列表/详情中的执行人信息 */
interface ExecutorItem {
    user_id: string;
}

/** 列表条目(含执行人、类型名) */
interface RecurringListItem {
    recurring_id: string;
    title: string;
    type_id: string;
    type_name: string | null;
    cycle_type: number;
    priority: number;
    next_generate_date: string;
    is_enabled: number;
    remark: string | null;
    user_id: string;
    executors: ExecutorItem[];
    create_time: string;
}

/** 列表原始行(getRawMany 返回) */
type RecurringListItemRow = Omit<RecurringListItem, 'executors' | 'type_name'>;

/** 列表响应 */
interface RecurringListResult {
    result: number;
    msg: string;
    datas?: { total: number; items: RecurringListItem[] };
}

/** 已生成实例条目(模板详情内展示) */
interface RecurringInstanceItem {
    todo_id: string;
    title: string;
    deadline: string;
    is_completed: number;
    completed_time: string | null;
    create_time: string;
}

/** 详情数据(在列表条目基础上增加实例列表) */
interface RecurringDetailData extends Omit<RecurringListItem, 'type_name'> {
    type_name: string | null;
    update_time: string;
    status: number;
    /** 已生成实例总数 */
    instance_total: number;
    /** 已生成实例列表(最近50条,按截止日期倒序) */
    instances: RecurringInstanceItem[];
}

/** 详情响应 */
interface RecurringDetailResult {
    result: number;
    msg: string;
    datas?: RecurringDetailData;
}

/** 创建响应 */
interface RecurringCreateResult {
    result: number;
    msg: string;
    datas?: { recurring_id: string };
}

/** 操作类响应(修改/删除/停用启用) */
interface RecurringOpResult {
    result: number;
    msg: string;
}

/** 扫描响应 */
interface RecurringScanResult {
    result: number;
    msg: string;
    datas?: { generated: number };
}

/** 周期起止(首日与末日,均为当天 0 点) */
interface PeriodRange {
    start: Dayjs;
    end: Dayjs;
}

/**
 * 计算某日期所在自然周期的起止
 * 周=周一至周日(手动按星期偏移,不依赖 dayjs isoWeek 插件);
 * 月=自然月;季=自然季(1-3月为第1季度);年=自然年
 *
 * @param cycleType 周期类型
 * @param date 任意日期
 */
function getPeriodRange(cycleType: RecurringCycleType, date: Dayjs): PeriodRange {
    const day = date.startOf('day');
    switch (cycleType) {
        case RecurringCycleType.Weekly: {
            // dayjs 默认周起始为周日,偏移到周一
            const offset = (day.day() + 6) % 7;
            const start = day.subtract(offset, 'day');
            return { start, end: start.add(6, 'day') };
        }
        case RecurringCycleType.Monthly:
            return { start: day.startOf('month'), end: day.endOf('month').startOf('day') };
        case RecurringCycleType.Quarterly: {
            const start = day.month(Math.floor(day.month() / 3) * 3).startOf('month');
            return { start, end: start.add(2, 'month').endOf('month').startOf('day') };
        }
        case RecurringCycleType.Yearly: {
            const start = day.startOf('year');
            return { start, end: start.endOf('year').startOf('day') };
        }
    }
}

/**
 * 计算下一周期首日(从当前周期首日推进一个周期)
 *
 * @param cycleType 周期类型
 * @param range 当前周期起止
 */
function getNextPeriodStart(cycleType: RecurringCycleType, range: PeriodRange): Dayjs {
    switch (cycleType) {
        case RecurringCycleType.Weekly:
            return range.start.add(7, 'day');
        case RecurringCycleType.Monthly:
            return range.start.add(1, 'month');
        case RecurringCycleType.Quarterly:
            return range.start.add(3, 'month');
        case RecurringCycleType.Yearly:
            return range.start.add(1, 'year');
    }
}

/**
 * 拼接周期实例标题:周期标识 + 事项名称
 * 周=周期开始日(如 2026年1月5日整理发票);月=2026年1月整理发票;
 * 季=2026年第1季度整理发票;年=2026年度整理发票
 *
 * @param cycleType 周期类型
 * @param range 实例所在周期起止
 * @param title 模板事项名称
 */
function buildInstanceTitle(
    cycleType: RecurringCycleType,
    range: PeriodRange,
    title: string
): string {
    switch (cycleType) {
        case RecurringCycleType.Weekly:
            return `${range.start.format('YYYY年M月D日')}${title}`;
        case RecurringCycleType.Monthly:
            return `${range.start.format('YYYY年M月')}${title}`;
        case RecurringCycleType.Quarterly:
            return `${range.start.year()}年第${Math.floor(range.start.month() / 3) + 1}季度${title}`;
        case RecurringCycleType.Yearly:
            return `${range.start.year()}年度${title}`;
    }
}

export class RecurringTodoService {
    private recurringRepository = AppDataSource.getRepository(RecurringTodo);
    private templateExecutorRepository = AppDataSource.getRepository(RecurringTodoExecutor);
    private todoRepository = AppDataSource.getRepository(Todo);
    private todoExecutorRepository = AppDataSource.getRepository(TodoExecutor);
    private typeRepository = AppDataSource.getRepository(TodoType);
    private logger = getLogger('RECURRING_TODO_SERV');

    /**
     * 新建周期待办模板(POST /recurringTodo/create)
     * - 仅管理员;待办类型必须存在且未停用
     * - 事务内:插入模板与执行人关联,并立即生成当前周期首条实例(截止=当前周期末),
     *   下次生成日期初始化为下一周期首日
     *
     * @param dto 创建参数
     */
    async create(dto: CreateRecurringTodoDto): Promise<RecurringCreateResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '无权限操作,仅管理员可维护周期待办');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const recurringId = await AppDataSource.transaction(async (manager) => {
                // 1. 类型存在性校验
                const typeExists = await manager.findOne(TodoType, {
                    where: { type_id: dto.type_id, status: CommonStatus.Normal },
                });
                if (!typeExists) {
                    throw new BusinessError(9000, '待办类型不存在或已停用');
                }

                // 2. 插入模板;下次生成日期=下一周期首日
                const range = getPeriodRange(dto.cycle_type, dayjs());
                const now = new Date();
                const template = manager.create(RecurringTodo, {
                    recurring_id: v7().replace(/-/g, ''),
                    title: dto.title,
                    type_id: dto.type_id,
                    cycle_type: dto.cycle_type,
                    priority: dto.priority ?? TodoPriority.Normal,
                    next_generate_date: getNextPeriodStart(dto.cycle_type, range).toDate(),
                    is_enabled: CommonStatus.Normal,
                    remark: dto.remark ?? null,
                    user_id: dto.user_id,
                    status: CommonStatus.Normal,
                    create_time: now,
                    update_time: now,
                });
                await manager.save(template);

                // 3. 批量插入模板执行人关联
                await this.saveTemplateExecutors(manager, template.recurring_id, dto.executor_ids);

                // 4. 创建当天立即生成当前周期首条实例(截止=当前周期末)
                await this.insertInstance(manager, template, range, now);

                this.logger.info('周期待办模板新建完成:', {
                    recurring_id: template.recurring_id,
                    title: template.title,
                    cycle_type: template.cycle_type,
                });
                return template.recurring_id;
            });

            await recordOperation({
                operationType: 'RECURRING_TODO',
                operationCode: 'create_recurring_todo',
                operationDesc: `新建周期待办模板「${dto.title}」并生成当前周期实例`,
                operatorId: dto.user_id,
                targetType: 'recurring_todo',
                targetId: recurringId,
                targetName: dto.title,
                newValue: JSON.stringify({
                    title: dto.title,
                    cycle_type: dto.cycle_type,
                    priority: dto.priority ?? TodoPriority.Normal,
                    executor_count: dto.executor_ids.length,
                }),
            });
            return { result: 0, msg: '创建成功', datas: { recurring_id: recurringId } };
        } catch (error) {
            this.logger.error('周期待办模板新建失败:', error);
            await recordOperation({
                operationType: 'RECURRING_TODO',
                operationCode: 'create_recurring_todo',
                operationDesc: '新建周期待办模板失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetName: dto.title,
            });
            if (error instanceof BusinessError) {
                return { result: 1, msg: error.message };
            }
            return { result: 1, msg: '新建失败' };
        }
    }

    /**
     * 修改周期待办模板(POST /recurringTodo/update)
     * - 仅管理员;仅正常状态模板可修改
     * - 全部业务字段可选,仅更新传入字段;变更从下一个周期生效,已生成实例不动
     * - 仅当周期类型被修改时,下次生成日期按新周期重算为下一周期首日
     * - 传入 executor_ids 时整体替换执行人列表
     *
     * @param dto 修改参数(recurring_id 必填,其余可选)
     */
    async update(dto: UpdateRecurringTodoDto): Promise<RecurringOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '无权限操作,仅管理员可维护周期待办');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const template = await this.recurringRepository.findOne({
                where: { recurring_id: dto.recurring_id, status: CommonStatus.Normal },
            });
            if (!template) {
                return { result: 1, msg: '周期待办模板不存在或已删除' };
            }

            await AppDataSource.transaction(async (manager) => {
                // 1. 类型存在性校验(传入时)
                if (dto.type_id) {
                    const typeExists = await manager.findOne(TodoType, {
                        where: { type_id: dto.type_id, status: CommonStatus.Normal },
                    });
                    if (!typeExists) {
                        throw new BusinessError(9000, '待办类型不存在或已停用');
                    }
                }

                // 2. 更新模板字段(仅更新传入字段)
                if (dto.title) {
                    template.title = dto.title;
                }
                if (dto.type_id) {
                    template.type_id = dto.type_id;
                }
                if (dto.priority) {
                    template.priority = dto.priority;
                }
                if (dto.remark) {
                    template.remark = dto.remark;
                }

                // 3. 周期类型被修改时,下次生成日期按新周期重算为下一周期首日
                if (dto.cycle_type && dto.cycle_type !== template.cycle_type) {
                    template.cycle_type = dto.cycle_type;
                    const range = getPeriodRange(template.cycle_type, dayjs());
                    template.next_generate_date = getNextPeriodStart(
                        template.cycle_type,
                        range
                    ).toDate();
                }
                template.update_time = new Date();
                await manager.save(RecurringTodo, template);

                // 4. 执行人列表传入时整体替换
                if (dto.executor_ids) {
                    await manager.delete(RecurringTodoExecutor, {
                        recurring_id: dto.recurring_id,
                    });
                    await this.saveTemplateExecutors(manager, dto.recurring_id, dto.executor_ids);
                }
            });

            this.logger.info('周期待办模板修改完成:', { recurring_id: dto.recurring_id });

            await recordOperation({
                operationType: 'RECURRING_TODO',
                operationCode: 'update_recurring_todo',
                operationDesc: `修改周期待办模板「${template.title}」`,
                operatorId: dto.user_id,
                targetType: 'recurring_todo',
                targetId: template.recurring_id,
                targetName: template.title,
                oldValue: JSON.stringify({
                    title: template.title,
                    cycle_type: template.cycle_type,
                    priority: template.priority,
                    remark: template.remark,
                }),
                newValue: JSON.stringify({
                    title: dto.title ?? template.title,
                    cycle_type: dto.cycle_type ?? template.cycle_type,
                    priority: dto.priority ?? template.priority,
                    remark: dto.remark ?? template.remark,
                    executor_ids: dto.executor_ids,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('周期待办模板修改失败:', error);
            await recordOperation({
                operationType: 'RECURRING_TODO',
                operationCode: 'update_recurring_todo',
                operationDesc: '修改周期待办模板失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.recurring_id,
            });
            if (error instanceof BusinessError) {
                return { result: 1, msg: error.message };
            }
            return { result: 1, msg: '修改失败' };
        }
    }

    /**
     * 删除周期待办模板(POST /recurringTodo/delete)
     * - 仅管理员;软删除:status 置为2,停止未来生成
     * - 已生成的历史待办实例与执行人关联保留不动
     *
     * @param dto 模板ID与操作人
     */
    async delete(dto: RecurringIdDto): Promise<RecurringOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '无权限操作,仅管理员可维护周期待办');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const template = await this.recurringRepository.findOne({
                where: { recurring_id: dto.recurring_id, status: CommonStatus.Normal },
            });
            if (!template) {
                return { result: 1, msg: '周期待办模板不存在或已删除' };
            }

            await this.recurringRepository.update(
                { recurring_id: dto.recurring_id },
                { status: CommonStatus.Disabled, update_time: new Date() }
            );
            this.logger.info('周期待办模板删除完成:', { recurring_id: dto.recurring_id });

            await recordOperation({
                operationType: 'RECURRING_TODO',
                operationCode: 'delete_recurring_todo',
                operationDesc: `删除周期待办模板「${template.title}」(停止未来生成,已生成实例保留)`,
                operatorId: dto.user_id,
                targetType: 'recurring_todo',
                targetId: template.recurring_id,
                targetName: template.title,
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('周期待办模板删除失败:', error);
            await recordOperation({
                operationType: 'RECURRING_TODO',
                operationCode: 'delete_recurring_todo',
                operationDesc: '删除周期待办模板失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.recurring_id,
            });
            return { result: 1, msg: '删除失败' };
        }
    }

    /**
     * 周期待办模板启用状态变更(POST /recurringTodo/setEnabled)
     * - 仅管理员;停用暂停生成可恢复;启用后若下次生成日期已过,
     *   下一次扫描自动补上当前周期实例(无需特殊处理)
     * - 传入与当前相同的状态视为幂等操作,直接返回成功
     *
     * @param dto 模板ID、目标启用状态与操作人
     */
    async setEnabled(dto: SetRecurringStatusDto): Promise<RecurringOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '无权限操作,仅管理员可维护周期待办');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const template = await this.recurringRepository.findOne({
                where: { recurring_id: dto.recurring_id, status: CommonStatus.Normal },
            });
            if (!template) {
                return { result: 1, msg: '周期待办模板不存在或已删除' };
            }
            if (template.is_enabled === dto.is_enabled) {
                return { result: 0, msg: 'success' };
            }

            await this.recurringRepository.update(
                { recurring_id: dto.recurring_id },
                { is_enabled: dto.is_enabled, update_time: new Date() }
            );
            this.logger.info('周期待办模板启用状态变更:', {
                recurring_id: dto.recurring_id,
                is_enabled: dto.is_enabled,
            });

            await recordOperation({
                operationType: 'RECURRING_TODO',
                operationCode: 'set_recurring_status',
                operationDesc: `周期待办模板「${template.title}」${dto.is_enabled === CommonStatus.Normal ? '启用' : '停用'}`,
                operatorId: dto.user_id,
                targetType: 'recurring_todo',
                targetId: template.recurring_id,
                targetName: template.title,
                oldValue: JSON.stringify({ is_enabled: template.is_enabled }),
                newValue: JSON.stringify({ is_enabled: dto.is_enabled }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('周期待办模板启用状态变更失败:', error);
            await recordOperation({
                operationType: 'RECURRING_TODO',
                operationCode: 'set_recurring_status',
                operationDesc: '周期待办模板启用状态变更失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.recurring_id,
            });
            return { result: 1, msg: '操作失败' };
        }
    }

    /**
     * 分页查询周期待办模板列表(GET /recurringTodo/list)
     * - 仅管理员;只查正常状态(status=1,含启用与停用)
     * - 支持筛选:周期类型、待办类型、启用状态、关键字(事项名称模糊)
     * - 执行人/类型名批量联查后内存组装;按创建时间降序
     *
     * @param dto 分页与筛选参数
     */
    async list(dto: ListRecurringTodoDto): Promise<RecurringListResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '无权限操作,仅管理员可查看周期待办');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const queryBuilder = this.recurringRepository
                .createQueryBuilder('recurring')
                .select([
                    'recurring.recurring_id AS recurring_id',
                    'recurring.title AS title',
                    'recurring.type_id AS type_id',
                    'recurring.cycle_type AS cycle_type',
                    'recurring.priority AS priority',
                    "to_char(recurring.next_generate_date, 'YYYY-MM-DD') AS next_generate_date",
                    'recurring.is_enabled AS is_enabled',
                    'recurring.remark AS remark',
                    'recurring.user_id AS user_id',
                    "to_char(recurring.create_time, 'YYYY-MM-DD HH24:MI:SS') AS create_time",
                ])
                .where('recurring.status = :status', { status: CommonStatus.Normal });

            if (dto.cycle_type) {
                queryBuilder.andWhere('recurring.cycle_type = :cycleType', {
                    cycleType: dto.cycle_type,
                });
            }
            if (dto.type_id) {
                queryBuilder.andWhere('recurring.type_id = :typeId', { typeId: dto.type_id });
            }
            if (dto.is_enabled) {
                queryBuilder.andWhere('recurring.is_enabled = :isEnabled', {
                    isEnabled: dto.is_enabled,
                });
            }
            if (dto.keyword) {
                queryBuilder.andWhere('recurring.title LIKE :keyword', {
                    keyword: `%${dto.keyword}%`,
                });
            }

            const start = (dto.pageIndex - 1) * dto.pageSize;
            const total = await queryBuilder.getCount();
            queryBuilder.orderBy('recurring.create_time', 'DESC');

            const rows = await queryBuilder
                .limit(dto.pageSize)
                .offset(start)
                .getRawMany<RecurringListItemRow>();

            // 批量组装关联数据(执行人、类型名)
            const recurringIds = rows.map((row) => row.recurring_id);
            const [executorMap, typeMap] = await Promise.all([
                this.loadExecutors(recurringIds),
                this.loadTypeNames(rows.map((row) => row.type_id)),
            ]);

            const items: RecurringListItem[] = rows.map((row) => ({
                ...row,
                type_name: typeMap.get(row.type_id) ?? null,
                executors: executorMap.get(row.recurring_id) ?? [],
            }));

            return { result: 0, msg: 'success', datas: { total, items } };
        } catch (error) {
            this.logger.error('查询周期待办模板列表失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 周期待办模板详情(GET /recurringTodo/detail)
     * - 仅管理员;返回模板全部字段、执行人列表、
     *   已生成实例列表(最近50条,按截止日期倒序)与实例总数
     *
     * @param dto 模板ID与操作人
     */
    async detail(dto: RecurringIdDto): Promise<RecurringDetailResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '无权限操作,仅管理员可查看周期待办');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const template = await this.recurringRepository.findOne({
                where: { recurring_id: dto.recurring_id, status: CommonStatus.Normal },
            });
            if (!template) {
                return { result: 1, msg: '周期待办模板不存在或已删除' };
            }

            // 并行查询执行人、已生成实例、实例总数、类型名
            const [executors, instances, instanceTotal, typeMap] = await Promise.all([
                this.templateExecutorRepository.find({
                    where: { recurring_id: dto.recurring_id },
                    order: { create_time: 'ASC' },
                }),
                this.todoRepository.find({
                    where: { source_recurring_id: dto.recurring_id, status: CommonStatus.Normal },
                    order: { deadline: 'DESC' },
                    take: 50,
                }),
                this.todoRepository.count({
                    where: { source_recurring_id: dto.recurring_id, status: CommonStatus.Normal },
                }),
                this.loadTypeNames([template.type_id]),
            ]);

            const datas: RecurringDetailData = {
                recurring_id: template.recurring_id,
                title: template.title,
                type_id: template.type_id,
                type_name: typeMap.get(template.type_id) ?? null,
                cycle_type: template.cycle_type,
                priority: template.priority,
                next_generate_date: dayjs(template.next_generate_date).format('YYYY-MM-DD'),
                is_enabled: template.is_enabled,
                remark: template.remark,
                user_id: template.user_id,
                executors: executors.map((item) => ({ user_id: item.user_id })),
                instance_total: instanceTotal,
                instances: instances.map((item) => ({
                    todo_id: item.todo_id,
                    title: item.title,
                    deadline: dayjs(item.deadline).format('YYYY-MM-DD'),
                    is_completed: item.is_completed,
                    completed_time: item.completed_time
                        ? dayjs(item.completed_time).format('YYYY-MM-DD HH:mm:ss')
                        : null,
                    create_time: dayjs(item.create_time).format('YYYY-MM-DD HH:mm:ss'),
                })),
                status: template.status,
                create_time: dayjs(template.create_time).format('YYYY-MM-DD HH:mm:ss'),
                update_time: dayjs(template.update_time).format('YYYY-MM-DD HH:mm:ss'),
            };
            return { result: 0, msg: 'success', datas };
        } catch (error) {
            this.logger.error('查询周期待办模板详情失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 周期扫描生成(每天 00:05 定时任务与服务启动补扫时调用)
     * - 仅处理 启用且未删除 的模板
     * - 单一规则:今天 >= 模板下次生成日期 → 生成"今天所在周期"的待办实例
     *   (标题按周期拼接、截止=周期末日、优先级/类型/备注/执行人照抄模板),
     *   并把下次生成日期推进到下一周期首日;否则什么都不做
     * - 该规则统一覆盖:正常触发;宕机自愈(恢复后第一次扫描只补当前周期,
     *   错过的历史周期永久跳过);删除实例不复活(日期已推进,本周期不再生成);
     *   停用跨期后启用(日期已过期则下次扫描立即补当前周期)
     * - 纯时间驱动,与任何待办的完成状态无关;每模板每周期至多一条实例,
     *   由日期推进保证,无需按周期查重
     * - 单个模板生成失败(事务回滚)不影响其他模板,只记日志
     *
     * @param today 今天,格式 YYYY-MM-DD(缺省取服务器当天;测试注入用)
     */
    async runScan(today?: string): Promise<RecurringScanResult> {
        const todayStr = today ?? dayjs().format('YYYY-MM-DD');
        try {
            const templates = await this.recurringRepository.find({
                where: { status: CommonStatus.Normal, is_enabled: CommonStatus.Normal },
            });

            let generated = 0;
            for (const template of templates) {
                const nextDate = dayjs(template.next_generate_date).format('YYYY-MM-DD');
                // 未到下次生成日期:什么都不做
                if (todayStr < nextDate) {
                    continue;
                }
                const ok = await this.generateInstance(template, todayStr);
                if (ok) {
                    generated += 1;
                }
            }

            if (generated > 0) {
                this.logger.info('周期待办扫描完成:', { today: todayStr, generated });
            }
            return { result: 0, msg: 'success', datas: { generated } };
        } catch (error) {
            this.logger.error('周期待办扫描生成失败:', error);
            return { result: 1, msg: '扫描失败' };
        }
    }

    /**
     * 为模板生成"今天所在周期"的待办实例(事务:实例+执行人+日期推进原子生效,
     * 部分失败整体回滚,保证"每周期至多一条实例"不被破坏)
     *
     * @param template 周期模板
     * @param todayStr 今天,格式 YYYY-MM-DD
     * @returns true-生成成功,false-失败(已记日志)
     */
    private async generateInstance(template: RecurringTodo, todayStr: string): Promise<boolean> {
        try {
            await AppDataSource.transaction(async (manager) => {
                const range = getPeriodRange(template.cycle_type, dayjs(todayStr));
                const now = new Date();
                await this.insertInstance(manager, template, range, now);
                // 推进下次生成日期到下一周期首日
                await manager.update(
                    RecurringTodo,
                    { recurring_id: template.recurring_id },
                    {
                        next_generate_date: getNextPeriodStart(template.cycle_type, range).toDate(),
                        update_time: now,
                    }
                );
            });
            return true;
        } catch (error) {
            this.logger.error(`周期待办实例生成失败(${template.recurring_id}):`, error);
            return false;
        }
    }

    /**
     * 插入一条周期实例待办(须在事务内调用)
     * - 标题按周期拼接,截止=周期末日,优先级/类型/备注/创建人照抄模板
     * - 执行人从模板执行人关联照抄,写入 source_recurring_id 来源标识
     *
     * @param manager 事务管理器
     * @param template 周期模板
     * @param range 实例所在周期起止
     * @param now 当前时间(创建/更新时间)
     */
    private async insertInstance(
        manager: EntityManager,
        template: RecurringTodo,
        range: PeriodRange,
        now: Date
    ): Promise<void> {
        const todo = manager.create(Todo, {
            todo_id: v7().replace(/-/g, ''),
            title: buildInstanceTitle(template.cycle_type, range, template.title),
            type_id: template.type_id,
            priority: template.priority,
            deadline: range.end.toDate(),
            is_completed: YesNo.No,
            completed_time: null,
            attachments: null,
            remark: template.remark,
            user_id: template.user_id,
            status: CommonStatus.Normal,
            create_time: now,
            update_time: now,
            source_recurring_id: template.recurring_id,
        });
        await manager.save(todo);

        // 模板执行人照抄到实例
        const rows = await manager.find(RecurringTodoExecutor, {
            where: { recurring_id: template.recurring_id },
        });
        if (rows.length > 0) {
            const executors = rows.map((row) =>
                manager.create(TodoExecutor, {
                    relation_id: v7().replace(/-/g, ''),
                    todo_id: todo.todo_id,
                    user_id: row.user_id,
                    create_time: now,
                    update_time: now,
                })
            );
            await manager.save(executors);
        }
        this.logger.info('周期待办实例生成:', {
            recurring_id: template.recurring_id,
            todo_id: todo.todo_id,
            title: todo.title,
            deadline: range.end.format('YYYY-MM-DD'),
        });
    }

    /**
     * 批量插入模板执行人关联(须在事务内调用)
     *
     * @param manager 事务管理器
     * @param recurringId 周期模板ID
     * @param executorIds 执行人用户ID列表
     */
    private async saveTemplateExecutors(
        manager: EntityManager,
        recurringId: string,
        executorIds: string[]
    ): Promise<void> {
        const now = new Date();
        const executors = executorIds.map((userId) =>
            manager.create(RecurringTodoExecutor, {
                relation_id: v7().replace(/-/g, ''),
                recurring_id: recurringId,
                user_id: userId,
                create_time: now,
                update_time: now,
            })
        );
        await manager.save(executors);
    }

    /**
     * 批量查询模板的执行人列表,按 recurring_id 分组
     *
     * @param recurringIds 模板ID列表
     * @returns recurring_id → 执行人列表 映射
     */
    private async loadExecutors(recurringIds: string[]): Promise<Map<string, ExecutorItem[]>> {
        const map = new Map<string, ExecutorItem[]>();
        if (recurringIds.length === 0) {
            return map;
        }
        const executors = await this.templateExecutorRepository.find({
            where: { recurring_id: In(recurringIds) },
            order: { create_time: 'ASC' },
        });
        for (const item of executors) {
            const list = map.get(item.recurring_id) ?? [];
            list.push({ user_id: item.user_id });
            map.set(item.recurring_id, list);
        }
        return map;
    }

    /**
     * 批量查询类型名称(自动去空)
     *
     * @param typeIds 类型ID列表(可含 null/undefined)
     * @returns type_id → type_name 映射
     */
    private async loadTypeNames(
        typeIds: (string | null | undefined)[]
    ): Promise<Map<string, string>> {
        const ids = [...new Set(typeIds.filter((id): id is string => !!id))];
        const map = new Map<string, string>();
        if (ids.length === 0) {
            return map;
        }
        const types = await this.typeRepository.find({ where: { type_id: In(ids) } });
        for (const type of types) {
            map.set(type.type_id, type.type_name);
        }
        return map;
    }
}
