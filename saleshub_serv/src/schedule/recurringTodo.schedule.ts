import cron from 'node-cron';
import { recurringTodoService } from '../service/todo';
import { getLogger } from '../utils/logger.util';

const logger = getLogger('RECURRING_TODO');

/**
 * 注册周期待办定时任务
 *
 * - 每天 00:05(Asia/Shanghai)扫描一次,为到期的周期模板生成当前周期待办实例
 * - 服务启动时立即补扫一次:宕机重启后无需等到次日凌晨即可补上当前周期实例
 *   (runScan 按"下次生成日期"判断并推进,幂等,与定时触发重复执行安全)
 */
export function initializeSchedules(): void {
    // 每天 00:05 定时扫描
    cron.schedule(
        '5 0 * * *',
        () => {
            recurringTodoService
                .runScan()
                .then((res) => {
                    if (res.result !== 0) {
                        logger.error('周期待办定时扫描失败:', res.msg);
                    } else {
                        logger.info(
                            `周期待办定时扫描完成,生成 ${res.datas?.generated ?? 0} 条实例`
                        );
                    }
                })
                .catch((error) => {
                    logger.error('周期待办定时扫描异常:', error);
                });
        },
        { timezone: 'Asia/Shanghai' }
    );
    logger.info('✅ 周期待办定时任务已注册(每天 00:05,时区 Asia/Shanghai)');

    // 启动补扫(异步执行,不阻塞启动)
    recurringTodoService
        .runScan()
        .then((res) => {
            if (res.result !== 0) {
                logger.error('周期待办启动补扫失败:', res.msg);
            } else {
                logger.info(`周期待办启动补扫完成,生成 ${res.datas?.generated ?? 0} 条实例`);
            }
        })
        .catch((error) => {
            logger.error('周期待办启动补扫异常:', error);
        });
}
