/**
 * 文件下载工具:Blob 保存与 Content-Disposition 文件名解析
 */

/**
 * 从响应头 Content-Disposition 解析下载文件名
 * 优先取 RFC 5987 编码的 filename*(支持中文),回退到 filename 或默认名
 *
 * @param disposition 响应头 content-disposition 值(可能为空)
 * @param fallback 解析失败时的默认文件名
 */
export function parseDispositionFilename(
  disposition: string | undefined,
  fallback: string,
): string {
  if (!disposition) {
    return fallback;
  }
  const utf8Name = disposition.match(/filename\*=(?:UTF-8'')?([^;]+)/i)?.[1];
  if (utf8Name) {
    try {
      return decodeURIComponent(utf8Name.trim().replace(/^"|"$/g, ''));
    } catch {
      // 编码异常时回退到 filename 字段
    }
  }
  return disposition.match(/filename="?([^";]+)"?/i)?.[1] ?? fallback;
}

/**
 * 触发浏览器下载 Blob 文件
 *
 * @param blob 文件二进制内容
 * @param filename 保存的文件名
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
