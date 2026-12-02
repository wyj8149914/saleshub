/*
 * @Descripttion: 中间件
 * @version: 1.0.0
 * @Author: 王亚军
 * @Date: 2021-11-01 13:54:42
 */

import { Request, Response, NextFunction } from 'express';

import { JwtUtil } from '../utils/jwt.util';
import { appConfig } from '../config/env.config';
import { setRequestHttpMeta, setUserId } from '../context/requestContext';
import { getClientIp } from '../utils/util';

export async function jwtValidator(req: Request, res: Response, next: NextFunction): Promise<void> {
    // 与登录日志统一取真实客户端IP(优先X-Forwarded-For),去掉IPv6映射前缀
    const rawIp = getClientIp(req);
    const ip = rawIp.startsWith('::ffff:') ? rawIp.slice(7) : rawIp;
    res.locals.ipAddress = ip;
    setRequestHttpMeta({
        ipAddress: ip,
        requestMethod: req.method,
        requestPath: req.originalUrl,
        userAgent: req.get('user-agent') ?? undefined,
    });
    try {
        const publicPath = appConfig.publicPath;
        const path = req.path;
        if (publicPath.includes(path)) {
            next();
            return;
        }
        const bearerToken = req.headers.authorization;
        const jwt = bearerToken?.split(' ')[1];
        if (jwt) {
            // 校验token合法性,失败时抛错进入catch
            const decoded = JwtUtil.verify(jwt) as { sub: string } | undefined;
            if (decoded) {
                setUserId(decoded.sub);
            }
        }
        next();
    } catch (error) {
        next(error);
    }
}
