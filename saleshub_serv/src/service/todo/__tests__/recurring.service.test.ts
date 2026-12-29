import dayjs from 'dayjs';
import { RecurringTodoService } from '../recurring.service';
import { CommonStatus } from '../../../interfaces/common.enum';
import { TodoPriority } from '../../../interfaces/todo.enum';
import { RecurringTodo, RecurringTodoExecutor } from '../../../entity/recurringTodo.entity';

// ==================== Mock 基础设施 ====================

/** 审计日志 mock,避免测试触发真实日志写入(工厂内惰性转发,规避变量提升 TDZ) */
const mockRecordOperation = jest.fn().mockResolvedValue(undefined);

jest.mock('../../log', () => ({
    recordOperation: (...args: unknown[]) => mockRecordOperation(...args),
}));

/** 各实体仓储 mock,按实体类名路由(checkAdmin 走 User 仓储) */
const mockRepos = new Map<string, Record<string, jest.Mock>>();

function getMockRepo(entityName: string): Record<string, jest.Mock> {
    if (!mockRepos.has(entityName)) {
        mockRepos.set(entityName, {
            findOne: jest.fn(),
            find: jest.fn().mockResolvedValue([]),
            update: jest.fn().mockResolvedValue(undefined),
            save: jest.fn().mockResolvedValue(undefined),
            count: jest.fn().mockResolvedValue(0),
            createQueryBuilder: jest.fn(),
        });
    }
    return mockRepos.get(entityName)!;
}

/** 事务管理器 mock:transaction 直接以它回调,create 透传返回数据对象 */
const mockManager: Record<string, jest.Mock> = {
    findOne: jest.fn(),
    find: jest.fn().mockResolvedValue([]),
    create: jest.fn((_entity: unknown, data: unknown) => data),
    save: jest.fn().mockResolvedValue(undefined),
    update: jest.fn().mockResolvedValue(undefined),
    delete: jest.fn().mockResolvedValue(undefined),
};

/** transaction 回调参数容器(jest.mock 工厂提升,须经由对象间接引用规避 TDZ) */
const state: { manager?: Record<string, jest.Mock> } = {};

// 服务模块加载时即通过 AppDataSource 获取仓储,须在导入前完成 mock
jest.mock('../../../config/database.config', () => ({
    AppDataSource: {
        getRepository: (entity: { name: string }) => getMockRepo(entity.name),
        transaction: (cb: (manager: unknown) => unknown) => cb(state.manager),
    },
}));

/** 被测服务实例 */
const recurringTodoService = new RecurringTodoService();

/** 取某实体仓储 mock */
function repo(entityName: string): Record<string, jest.Mock> {
    return getMockRepo(entityName);
}

/** 组装周期模板行 */
function makeTemplate(overrides: Record<string, unknown> = {}): RecurringTodo {
    return {
        recurring_id: 'rec1',
        title: '整理发票',
        type_id: 't1',
        cycle_type: 1,
        priority: 4,
        next_generate_date: new Date('2026-01-05T00:00:00'),
        is_enabled: CommonStatus.Normal,
        remark: '每周整理',
        user_id: 'admin1',
        status: CommonStatus.Normal,
        create_time: new Date('2026-01-01T00:00:00'),
        update_time: new Date('2026-01-01T00:00:00'),
        ...overrides,
    } as RecurringTodo;
}

/** 取事务内保存的待办实例(带 todo_id 与来源模板标识) */
function savedTodos(): Record<string, unknown>[] {
    return mockManager.save.mock.calls
        .map((call) => call[0] as Record<string, unknown>)
        .filter((arg) => arg && typeof arg.todo_id === 'string' && 'source_recurring_id' in arg);
}

/** 取事务内保存的实例执行人数组 */
function savedExecutorRows(): Record<string, unknown>[] {
    return mockManager.save.mock.calls.flatMap((call) =>
        Array.isArray(call[0]) ? (call[0] as Record<string, unknown>[]) : []
    );
}

beforeEach(() => {
    jest.clearAllMocks();
    state.manager = mockManager;
    // 默认:操作人是管理员、待办类型存在;失败场景在各用例覆盖
    repo('User').findOne.mockResolvedValue({ role: 'admin' });
    mockManager.findOne.mockResolvedValue({ type_id: 't1' });
    mockManager.find.mockResolvedValue([]);
});

// ==================== runScan 扫描生成 ====================

describe('runScan', () => {
    test('未到下次生成日期不生成任何实例', async () => {
        repo('RecurringTodo').find.mockResolvedValue([
            makeTemplate({ next_generate_date: new Date('2026-01-12T00:00:00') }),
        ]);

        const result = await recurringTodoService.runScan('2026-01-11');

        expect(result.result).toBe(0);
        expect(result.datas?.generated).toBe(0);
        expect(mockManager.save).not.toHaveBeenCalled();
        expect(mockManager.update).not.toHaveBeenCalled();
    });

    test('扫描只处理启用且未删除的模板', async () => {
        await recurringTodoService.runScan('2026-01-05');

        expect(repo('RecurringTodo').find).toHaveBeenCalledWith({
            where: { status: CommonStatus.Normal, is_enabled: CommonStatus.Normal },
        });
    });

    test('每周模板到期生成当前周期实例并推进日期', async () => {
        // 2026-01-05 为周一,周期 01-05 ~ 01-11(周日)
        repo('RecurringTodo').find.mockResolvedValue([makeTemplate()]);
        mockManager.find.mockResolvedValue([
            { recurring_id: 'rec1', user_id: 'u1' },
            { recurring_id: 'rec1', user_id: 'u2' },
        ]);

        const result = await recurringTodoService.runScan('2026-01-05');

        expect(result.datas?.generated).toBe(1);
        const todos = savedTodos();
        expect(todos).toHaveLength(1);
        expect(todos[0].title).toBe('2026年1月5日整理发票');
        expect(todos[0].type_id).toBe('t1');
        expect(todos[0].priority).toBe(4);
        expect(todos[0].remark).toBe('每周整理');
        expect(todos[0].user_id).toBe('admin1');
        expect(todos[0].is_completed).toBe(1);
        expect(todos[0].source_recurring_id).toBe('rec1');
        expect(dayjs(todos[0].deadline as Date).format('YYYY-MM-DD')).toBe('2026-01-11');
        // 执行人照抄模板
        const executors = savedExecutorRows().filter((row) => 'todo_id' in row);
        expect(executors).toHaveLength(2);
        expect(new Set(executors.map((row) => row.user_id))).toEqual(new Set(['u1', 'u2']));
        // 下次生成日期推进到下周一
        expect(mockManager.update).toHaveBeenCalledWith(
            RecurringTodo,
            { recurring_id: 'rec1' },
            expect.objectContaining({
                next_generate_date: expect.any(Date),
            })
        );
        const updateCall = mockManager.update.mock.calls[0][2] as { next_generate_date: Date };
        expect(dayjs(updateCall.next_generate_date).format('YYYY-MM-DD')).toBe('2026-01-12');
    });

    test('每月模板生成月度实例,截止当月最后一天', async () => {
        repo('RecurringTodo').find.mockResolvedValue([
            makeTemplate({
                title: '整理库存',
                cycle_type: 2,
                next_generate_date: new Date('2026-02-01T00:00:00'),
            }),
        ]);

        // 迟于到期日两天(宕机自愈场景)仍生成 2 月周期
        const result = await recurringTodoService.runScan('2026-02-03');

        expect(result.datas?.generated).toBe(1);
        const todos = savedTodos();
        expect(todos[0].title).toBe('2026年2月整理库存');
        expect(dayjs(todos[0].deadline as Date).format('YYYY-MM-DD')).toBe('2026-02-28');
        const updateCall = mockManager.update.mock.calls[0][2] as { next_generate_date: Date };
        expect(dayjs(updateCall.next_generate_date).format('YYYY-MM-DD')).toBe('2026-03-01');
    });

    test('每季模板生成季度实例,截止季末最后一天', async () => {
        repo('RecurringTodo').find.mockResolvedValue([
            makeTemplate({
                cycle_type: 3,
                next_generate_date: new Date('2026-01-01T00:00:00'),
            }),
        ]);

        const result = await recurringTodoService.runScan('2026-02-10');

        expect(result.datas?.generated).toBe(1);
        const todos = savedTodos();
        expect(todos[0].title).toBe('2026年第1季度整理发票');
        expect(dayjs(todos[0].deadline as Date).format('YYYY-MM-DD')).toBe('2026-03-31');
        const updateCall = mockManager.update.mock.calls[0][2] as { next_generate_date: Date };
        expect(dayjs(updateCall.next_generate_date).format('YYYY-MM-DD')).toBe('2026-04-01');
    });

    test('每年模板生成年度实例,截止12月31日', async () => {
        repo('RecurringTodo').find.mockResolvedValue([
            makeTemplate({
                title: '整理档案',
                cycle_type: 4,
                next_generate_date: new Date('2026-01-01T00:00:00'),
            }),
        ]);

        const result = await recurringTodoService.runScan('2026-06-15');

        expect(result.datas?.generated).toBe(1);
        const todos = savedTodos();
        expect(todos[0].title).toBe('2026年度整理档案');
        expect(dayjs(todos[0].deadline as Date).format('YYYY-MM-DD')).toBe('2026-12-31');
        const updateCall = mockManager.update.mock.calls[0][2] as { next_generate_date: Date };
        expect(dayjs(updateCall.next_generate_date).format('YYYY-MM-DD')).toBe('2027-01-01');
    });

    test('宕机跨越多个周期只补当前周期,历史周期永久跳过', async () => {
        // 下次生成日期停在 1 月 5 日当周,恢复时已是 1 月 15 日(1月12日当周)
        repo('RecurringTodo').find.mockResolvedValue([makeTemplate()]);

        const result = await recurringTodoService.runScan('2026-01-15');

        expect(result.datas?.generated).toBe(1);
        const todos = savedTodos();
        expect(todos[0].title).toBe('2026年1月12日整理发票');
        expect(dayjs(todos[0].deadline as Date).format('YYYY-MM-DD')).toBe('2026-01-18');
        const updateCall = mockManager.update.mock.calls[0][2] as { next_generate_date: Date };
        expect(dayjs(updateCall.next_generate_date).format('YYYY-MM-DD')).toBe('2026-01-19');
    });

    test('宕机跨越整月只补当前月,不错误回填历史月', async () => {
        repo('RecurringTodo').find.mockResolvedValue([
            makeTemplate({
                title: '整理库存',
                cycle_type: 2,
                next_generate_date: new Date('2026-01-01T00:00:00'),
            }),
        ]);

        const result = await recurringTodoService.runScan('2026-03-05');

        expect(result.datas?.generated).toBe(1);
        const todos = savedTodos();
        expect(todos[0].title).toBe('2026年3月整理库存');
        expect(dayjs(todos[0].deadline as Date).format('YYYY-MM-DD')).toBe('2026-03-31');
    });

    test('重复扫描不重复生成(日期已推进则本周期不再生成)', async () => {
        const template = makeTemplate();
        repo('RecurringTodo').find.mockResolvedValue([template]);

        await recurringTodoService.runScan('2026-01-05');
        expect(savedTodos()).toHaveLength(1);

        // 日期推进后同日再扫:不再生成
        template.next_generate_date = new Date('2026-01-12T00:00:00');
        await recurringTodoService.runScan('2026-01-05');
        expect(savedTodos()).toHaveLength(1);
    });
});

// ==================== create 新建模板 ====================

describe('create', () => {
    test('非管理员被拒绝,不产生任何写入', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await recurringTodoService.create({
            title: '整理发票',
            type_id: 't1',
            cycle_type: 1,
            executor_ids: ['u1'],
            user_id: 'u1',
        });

        expect(result.result).toBe(1);
        expect(result.msg).toContain('仅管理员');
        expect(mockManager.save).not.toHaveBeenCalled();
    });

    test('管理员创建成功并立即生成当前周期首条实例', async () => {
        mockManager.find.mockResolvedValue([{ recurring_id: 'x', user_id: 'u1' }]);

        const result = await recurringTodoService.create({
            title: '整理发票',
            type_id: 't1',
            cycle_type: 2,
            executor_ids: ['u9'],
            user_id: 'admin1',
        });

        expect(result.result).toBe(0);
        expect(result.datas?.recurring_id).toEqual(expect.any(String));

        // 模板:默认优先级4、启用、下次生成日期=下月1日
        const templates = mockManager.save.mock.calls
            .map((call) => call[0] as Record<string, unknown>)
            .filter((arg) => arg && 'recurring_id' in arg && !('todo_id' in arg));
        expect(templates).toHaveLength(1);
        expect(templates[0].priority).toBe(TodoPriority.Normal);
        expect(templates[0].is_enabled).toBe(CommonStatus.Normal);
        expect(templates[0].next_generate_date).toEqual(expect.any(Date));
        expect(dayjs(templates[0].next_generate_date as Date).format('YYYY-MM-DD')).toBe(
            dayjs().startOf('month').add(1, 'month').format('YYYY-MM-DD')
        );

        // 首条实例:标题带月份、截止=当月最后一天、来源指向模板
        const todos = savedTodos();
        expect(todos).toHaveLength(1);
        expect(todos[0].title).toBe(`${dayjs().format('YYYY年M月')}整理发票`);
        expect(dayjs(todos[0].deadline as Date).format('YYYY-MM-DD')).toBe(
            dayjs().endOf('month').startOf('day').format('YYYY-MM-DD')
        );
        expect(todos[0].source_recurring_id).toBe(templates[0].recurring_id);
    });

    test('待办类型不存在或已停用时报错', async () => {
        mockManager.findOne.mockResolvedValue(null);

        const result = await recurringTodoService.create({
            title: '整理发票',
            type_id: 't-none',
            cycle_type: 1,
            executor_ids: ['u1'],
            user_id: 'admin1',
        });

        expect(result.result).toBe(1);
        expect(result.msg).toBe('待办类型不存在或已停用');
        expect(savedTodos()).toHaveLength(0);
    });
});

// ==================== update 修改模板 ====================

describe('update', () => {
    test('非管理员被拒绝', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await recurringTodoService.update({
            recurring_id: 'rec1',
            title: '改名',
            user_id: 'u1',
        });

        expect(result.result).toBe(1);
        expect(result.msg).toContain('仅管理员');
    });

    test('修改周期类型时下次生成日期按新周期重算', async () => {
        repo('RecurringTodo').findOne.mockResolvedValue(makeTemplate({ cycle_type: 1 }));

        const result = await recurringTodoService.update({
            recurring_id: 'rec1',
            cycle_type: 2,
            user_id: 'admin1',
        });

        expect(result.result).toBe(0);
        const templates = mockManager.save.mock.calls
            .flatMap((call) => call.filter((arg: unknown) => arg && typeof arg === 'object'))
            .filter((arg) => 'recurring_id' in (arg as Record<string, unknown>));
        const saved = templates[0] as unknown as Record<string, unknown>;
        expect(saved.cycle_type).toBe(2);
        expect(dayjs(saved.next_generate_date as Date).format('YYYY-MM-DD')).toBe(
            dayjs().startOf('month').add(1, 'month').format('YYYY-MM-DD')
        );
    });

    test('不修改周期类型时下次生成日期保持不变', async () => {
        const template = makeTemplate();
        repo('RecurringTodo').findOne.mockResolvedValue(template);

        await recurringTodoService.update({
            recurring_id: 'rec1',
            title: '整理发票据',
            user_id: 'admin1',
        });

        expect(template.title).toBe('整理发票据');
        expect(dayjs(template.next_generate_date).format('YYYY-MM-DD')).toBe('2026-01-05');
    });

    test('执行人传入时整体替换', async () => {
        repo('RecurringTodo').findOne.mockResolvedValue(makeTemplate());

        await recurringTodoService.update({
            recurring_id: 'rec1',
            executor_ids: ['u5', 'u6'],
            user_id: 'admin1',
        });

        expect(mockManager.delete).toHaveBeenCalledWith(RecurringTodoExecutor, {
            recurring_id: 'rec1',
        });
        const executorSaves = mockManager.save.mock.calls
            .flatMap((call) =>
                Array.isArray(call[0]) ? (call[0] as Record<string, unknown>[]) : []
            )
            .filter((row) => 'relation_id' in row)
            .map((row) => row.user_id);
        expect(new Set(executorSaves)).toEqual(new Set(['u5', 'u6']));
    });

    test('模板不存在或已删除时报错', async () => {
        repo('RecurringTodo').findOne.mockResolvedValue(null);

        const result = await recurringTodoService.update({
            recurring_id: 'rec-none',
            title: '改名',
            user_id: 'admin1',
        });

        expect(result.result).toBe(1);
        expect(result.msg).toBe('周期待办模板不存在或已删除');
    });
});

// ==================== delete / setEnabled ====================

describe('delete', () => {
    test('软删除置 status=2,不动历史实例', async () => {
        repo('RecurringTodo').findOne.mockResolvedValue(makeTemplate());

        const result = await recurringTodoService.delete({
            recurring_id: 'rec1',
            user_id: 'admin1',
        });

        expect(result.result).toBe(0);
        expect(repo('RecurringTodo').update).toHaveBeenCalledWith(
            { recurring_id: 'rec1' },
            expect.objectContaining({ status: CommonStatus.Disabled })
        );
        expect(mockManager.delete).not.toHaveBeenCalled();
    });
});

describe('setEnabled', () => {
    test('停用模板', async () => {
        repo('RecurringTodo').findOne.mockResolvedValue(makeTemplate());

        const result = await recurringTodoService.setEnabled({
            recurring_id: 'rec1',
            is_enabled: CommonStatus.Disabled,
            user_id: 'admin1',
        });

        expect(result.result).toBe(0);
        expect(repo('RecurringTodo').update).toHaveBeenCalledWith(
            { recurring_id: 'rec1' },
            expect.objectContaining({ is_enabled: CommonStatus.Disabled })
        );
    });

    test('传入相同状态幂等返回成功,不再更新', async () => {
        repo('RecurringTodo').findOne.mockResolvedValue(makeTemplate());

        const result = await recurringTodoService.setEnabled({
            recurring_id: 'rec1',
            is_enabled: CommonStatus.Normal,
            user_id: 'admin1',
        });

        expect(result.result).toBe(0);
        expect(repo('RecurringTodo').update).not.toHaveBeenCalled();
    });
});

// ==================== list / detail 权限 ====================

describe('list / detail 管理员校验', () => {
    test('非管理员查询列表被拒绝', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await recurringTodoService.list({
            user_id: 'u1',
            pageIndex: 1,
            pageSize: 10,
        });

        expect(result.result).toBe(1);
        expect(result.msg).toContain('仅管理员');
    });

    test('非管理员查询详情被拒绝', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await recurringTodoService.detail({ recurring_id: 'rec1', user_id: 'u1' });

        expect(result.result).toBe(1);
        expect(result.msg).toContain('仅管理员');
    });
});
