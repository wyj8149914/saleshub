/**
 * 跨模块共用服务工具(权限校验等)
 * 供各业务模块目录(process/log等)引用,避免同一校验逻辑多处复制
 */
export { checkAdmin, resolveIncludeStopped } from './permission';
