import { describe, expect, it } from 'vitest';
import { parseDispositionFilename } from '@/utils/download';

describe('parseDispositionFilename', () => {
  it('优先解析 RFC 5987 编码的中文文件名', () => {
    const encoded = encodeURIComponent('发票列表导出_20261205.xlsx');
    const disposition = `attachment; filename="invoices.xlsx"; filename*=UTF-8''${encoded}`;
    expect(parseDispositionFilename(disposition, '默认.xlsx')).toBe('发票列表导出_20261205.xlsx');
  });

  it('无 filename* 时回退到 filename 字段', () => {
    expect(parseDispositionFilename('attachment; filename="invoices.xlsx"', '默认.xlsx')).toBe(
      'invoices.xlsx',
    );
  });

  it('响应头缺失或无文件名时返回默认名', () => {
    expect(parseDispositionFilename(undefined, '默认.xlsx')).toBe('默认.xlsx');
    expect(parseDispositionFilename('attachment', '默认.xlsx')).toBe('默认.xlsx');
  });
});
