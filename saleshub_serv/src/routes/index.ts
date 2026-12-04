import { Application, Router } from 'express';
import invoiceRouter from './invoice.route';
import expenseRouter from './expense.route';
import salesOrderRouter from './salesOrder.route';
import customerRouter from './customer.route';
import quotationRouter from './quotation.route';
import todoRouter from './todo.route';
import processRouter from './process.route';
import experienceRouter from './experience.route';
import fileRouter from './file.route';
import userRouter from './user.route';
import inventoryRouter from './inventory.route';
import logRouter from './log.route';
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
    app.use(`${apiPrefix}/inventory`, inventoryRouter);
    app.use(`${apiPrefix}/file`, fileRouter);
    app.use(`${apiPrefix}/user`, userRouter);
    app.use(`${apiPrefix}/invoice`, invoiceRouter);
    app.use(`${apiPrefix}/expense`, expenseRouter);
    app.use(`${apiPrefix}/order`, salesOrderRouter);
    app.use(`${apiPrefix}/customer`, customerRouter);
    app.use(`${apiPrefix}/quote`, quotationRouter);
    app.use(`${apiPrefix}/todo`, todoRouter);
    app.use(`${apiPrefix}/process`, processRouter);
    app.use(`${apiPrefix}/experience`, experienceRouter);
    app.use(`${apiPrefix}/log`, logRouter);

    logger.info('✅ 路由初始化完成');
}

// 导出路由器（供后续模块使用）
export const router = Router();
