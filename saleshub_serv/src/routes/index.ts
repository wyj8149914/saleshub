import { Application, Router } from 'express';
import invoiceRouter from './invoice.route';
import expenseRouter from './expense.route';
import salesOrderRouter from './salesOrder.route';
import productionRouter from './production.route';
import customerRouter from './customer.route';
import quotationRouter from './quotation.route';
import contractRouter from './contract.route';
import todoRouter from './todo.route';
import todoTypeRouter from './todoType.route';
import recurringTodoRouter from './recurringTodo.route';
import processRouter from './process.route';
import processCategoryRouter from './processCategory.route';
import experienceRouter from './experience.route';
import fileRouter from './file.route';
import userRouter from './user.route';
import itemRouter from './item.route';
import productRouter from './product.route';
import stockRouter from './stock.route';
import itemTypeRouter from './itemType.route';
import warehouseRouter from './warehouse.route';
import loginLogRouter from './loginLog.route';
import operationLogRouter from './operationLog.route';
import statsRouter from './stats.route';
import { getLogger } from '../utils/logger.util';
import { appConfig } from '../config/env.config';
const logger = getLogger('SALESHUB_SERV');

/**
 * 初始化所有路由
 */
export function initializeRoutes(app: Application): void {
    // API路由前缀
    const apiPrefix = appConfig.apiPrefix;

    // 健康检查路由
    app.get(`${apiPrefix}/health`, (req, res) => {
        res.json({
            status: 'ok',
            timestamp: new Date().toISOString(),
            uptime: process.uptime(),
        });
    });

    // TODO: 添加各个模块的路由
    app.use(`${apiPrefix}/inventory`, itemRouter);
    app.use(`${apiPrefix}/inventory`, productRouter);
    app.use(`${apiPrefix}/inventory`, stockRouter);
    app.use(`${apiPrefix}/inventory`, itemTypeRouter);
    app.use(`${apiPrefix}/inventory`, warehouseRouter);
    app.use(`${apiPrefix}/file`, fileRouter);
    app.use(`${apiPrefix}/user`, userRouter);
    app.use(`${apiPrefix}/invoice`, invoiceRouter);
    app.use(`${apiPrefix}/expense`, expenseRouter);
    app.use(`${apiPrefix}/order`, salesOrderRouter);
    app.use(`${apiPrefix}/production`, productionRouter);
    app.use(`${apiPrefix}/customer`, customerRouter);
    app.use(`${apiPrefix}/quote`, quotationRouter);
    app.use(`${apiPrefix}/contract`, contractRouter);
    app.use(`${apiPrefix}/todo`, todoRouter);
    app.use(`${apiPrefix}/todo`, todoTypeRouter);
    app.use(`${apiPrefix}/recurringTodo`, recurringTodoRouter);
    app.use(`${apiPrefix}/process`, processCategoryRouter);
    app.use(`${apiPrefix}/process`, processRouter);
    app.use(`${apiPrefix}/experience`, experienceRouter);
    app.use(`${apiPrefix}/log`, loginLogRouter);
    app.use(`${apiPrefix}/log`, operationLogRouter);
    app.use(`${apiPrefix}/stats`, statsRouter);

    logger.info('✅ 路由初始化完成');
}

// 导出路由器（供后续模块使用）
export const router = Router();
