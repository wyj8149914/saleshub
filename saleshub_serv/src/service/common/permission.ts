import { AppDataSource } from '../../config/database.config';
import { User } from '../../entity/user.entity';

/**
 * 校验操作者是否为管理员,非管理员返回错误信息,管理员返回null
 * 各业务模块共用的权限校验(按请求者ID查角色,不抛异常,由调用方决定如何响应)
 *
 * @param requesterId 操作者用户ID
 * @param denyMsg 非管理员时的提示文案,各模块按业务场景自定义
 */
export async function checkAdmin(
    requesterId: string,
    denyMsg = '无权限操作'
): Promise<string | null> {
    const user = await AppDataSource.getRepository(User).findOne({
        where: { user_id: requesterId },
        select: ['role'],
    });
    if (!user) {
        return '用户不存在';
    }
    if (user.role !== 'admin') {
        return denyMsg;
    }
    return null;
}

/**
 * 解析"是否包含已停用"标记
 * 仅管理员生效;普通用户传入时静默忽略,仍只查正常状态
 *
 * @param userId 请求者用户ID(缺省视为普通用户)
 * @param includeStopped 前端传入的包含停用标记(1-请求包含)
 * @returns true-包含停用数据
 */
export async function resolveIncludeStopped(
    userId: string | undefined,
    includeStopped?: number
): Promise<boolean> {
    if (includeStopped !== 1 || !userId) {
        return false;
    }
    const denyMsg = await checkAdmin(userId);
    return !denyMsg;
}
