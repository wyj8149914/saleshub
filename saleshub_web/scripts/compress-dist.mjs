/**
 * 构建产物预压缩脚本:为 dist 下的文本类资源生成 .gz(gzip)与 .br(brotli)伴随文件
 *
 * 用途:配合 nginx `gzip_static on` / `brotli_static on` 直接下发预压缩文件,
 * 省去 nginx 动态压缩的 CPU 开销;未开启静态压缩指令时产物行为不变
 * (仅发布包多占一些磁盘空间)。图片/字体等本身已压缩的格式跳过。
 *
 * 用法:vite build 完成后自动执行(build-only 脚本已串联),也可手动 `node scripts/compress-dist.mjs`
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';

/** 需要预压缩的文本类资源扩展名 */
const TEXT_EXTENSIONS = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt']);
/** gzip 最高压缩级别 */
const GZIP_LEVEL = 9;
/** brotli 最高压缩级别(11),生成最慢但体积最小,构建期一次性成本可接受 */
const BROTLI_QUALITY = constants.BROTLI_MAX_QUALITY;

/** 递归收集目录下全部文件路径 */
async function collectFiles(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            files.push(...(await collectFiles(fullPath)));
        } else if (entry.isFile()) {
            files.push(fullPath);
        }
    }
    return files;
}

 

// oxlint-disable no-console(构建脚本需要向终端输出进度与结果)
async function main() {
    const distDir = fileURLToPath(new URL('../dist', import.meta.url));
    const files = await collectFiles(distDir);

    let originalTotal = 0;
    let gzipTotal = 0;
    let brotliTotal = 0;
    let compressedCount = 0;

    for (const filePath of files) {
        if (!TEXT_EXTENSIONS.has(path.extname(filePath).toLowerCase())) {
            continue;
        }
        const content = await readFile(filePath);
        const gzip = gzipSync(content, { level: GZIP_LEVEL });
        const brotli = brotliCompressSync(content, {
            params: { [constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY },
        });
        await Promise.all([
            writeFile(`${filePath}.gz`, gzip),
            writeFile(`${filePath}.br`, brotli),
        ]);
        originalTotal += content.length;
        gzipTotal += gzip.length;
        brotliTotal += brotli.length;
        compressedCount += 1;
    }

    if (compressedCount === 0) {
        console.log('[compress-dist] dist 目录下没有可压缩的文本资源');
        return;
    }
    const kb = (bytes) => `${(bytes / 1024).toFixed(1)} kB`;
    console.log(
        `[compress-dist] 已为 ${compressedCount} 个文件生成 .gz/.br: ` +
            `原始 ${kb(originalTotal)} → gzip ${kb(gzipTotal)} → brotli ${kb(brotliTotal)}`,
    );
}

main().catch((error) => {
    console.error('[compress-dist] 预压缩失败:', error);
    process.exitCode = 1;
});
