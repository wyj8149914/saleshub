import fs from 'fs';
import path from 'path';
import puppeteer, { Browser } from 'puppeteer';
import { companyProfile } from '../../config/company.config';

/** 报价单PDF明细行渲染数据 */
export interface QuotePdfItem {
    product_name: string;
    spec1: string | null;
    spec2: string | null;
    unit: string | null;
    quantity: number;
    price: string;
    amount: string;
    remark: string | null;
}

/** 报价单PDF渲染数据(客户信息取报价单快照) */
export interface QuotePdfData {
    quote_no: string;
    customer_name: string;
    customer_address: string | null;
    contact_name: string;
    contact_phone: string;
    /** 报价日期,格式 YYYY-MM-DD */
    quote_date: string;
    delivery_note: string | null;
    invoice_note: string | null;
    valid_days: number;
    total_amount: string;
    items: QuotePdfItem[];
}

/**
 * HTML 转义,防止单据文本内容破坏页面结构
 *
 * @param value 原始文本
 */
function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/**
 * 转义后的文本展示:空值渲染为空串
 *
 * @param value 可空文本
 */
function esc(value: string | null | undefined): string {
    return escapeHtml(value ?? '');
}

/**
 * 金额展示:去掉多余的尾零(7.00 → 7,14000.00 → 14000)
 *
 * @param value 金额数字字符串
 */
function money(value: string): string {
    const num = Number(value);
    if (!Number.isFinite(num)) {
        return '0';
    }
    return String(num);
}

/**
 * 日期转中文格式:2026-12-04 → 2026年12月04日
 *
 * @param dateStr YYYY-MM-DD 格式日期
 */
function cnDate(dateStr: string): string {
    const [y, m, d] = dateStr.split('-');
    return `${y}年${m}月${d}日`;
}

/** 公司图标 data URI,setContent 无法加载相对路径,内联后标题才能显示 */
let logoDataUri: string | null = null;

/**
 * 读取公司图标并转为 data URI
 * 路径取 companyProfile.logo,相对进程工作目录
 */
function getLogoDataUri(): string {
    if (!logoDataUri) {
        const filePath = path.resolve(process.cwd(), companyProfile.logo);
        const base64 = fs.readFileSync(filePath).toString('base64');
        logoDataUri = `data:image/png;base64,${base64}`;
    }
    return logoDataUri;
}

/**
 * 渲染报价单 HTML
 *
 * 版式严格按仓库报价单模板 docx 复刻:标题、双方信息区(左客户右我方)、
 * 固定导语、九列明细表(序号/产品名称/详情规格1/详情规格2/单位/数量/单价/金额/备注)、
 * 合计行、说明区(相关说明、开票说明原文并保留换行)、落款(我方单位+报价日期)。
 * 按约定 PDF 上不显示报价单编号。
 *
 * @param data 报价单渲染数据
 */
export function renderQuoteHtml(data: QuotePdfData): string {
    const rows = data.items
        .map(
            (item, index) => `
                <tr>
                    <td>${index + 1}</td>
                    <td>${esc(item.product_name)}</td>
                    <td>${esc(item.spec1)}</td>
                    <td>${esc(item.spec2)}</td>
                    <td>${esc(item.unit)}</td>
                    <td>${item.quantity}</td>
                    <td>${money(item.price)}</td>
                    <td>&yen;${money(item.amount)}</td>
                    <td>${esc(item.remark)}</td>
                </tr>`
        )
        .join('');

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<title>报价单</title>
<style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
        font-family: 'SimSun', 'Microsoft YaHei', sans-serif;
        font-size: 13px;
        color: #000;
        line-height: 1.7;
    }
    .doc { width: 100%; }
    h1.title {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        font-size: 26px;
        font-weight: bold;
        margin: 6px 0 18px;
    }
    h1.title .logo { height: 32px; width: auto; }
    h1.title span { letter-spacing: 8px; margin-right: -8px; }
    .party { width: 100%; table-layout: fixed; border-collapse: collapse; margin-bottom: 14px; }
    .party td { vertical-align: top; padding: 0 4px; }
    .table { width: 100%; border-collapse: collapse; margin: 10px 0 14px; }
    .table th, .table td { border: 1px solid #000; text-align: center; padding: 5px 4px; }
    .table th { font-weight: bold; background: #f2f2f2; }
    .table .total-label { text-align: right; padding-right: 12px; font-weight: bold; }
    .intro { margin-bottom: 10px; font-size: 12pt; font-weight: bold; }
    .notes p { margin: 2px 0; }
    .notes .pre { white-space: pre-wrap; }
    .sign { margin-top: 26px; text-align: right; padding-right: 24px; }
    .sign p { margin: 4px 0; }
</style>
</head>
<body>
<div class="doc">
    <h1 class="title"><img class="logo" src="${getLogoDataUri()}" alt="" /><span>报价单</span></h1>
    <table class="party">
        <tr>
            <td>
                <p>客户单位(个人)：${esc(data.customer_name)}</p>
                <p>单位地址：${esc(data.customer_address)}</p>
                <p>联系人：${esc(data.contact_name)}</p>
                <p>联系方式：${esc(data.contact_phone)}</p>
            </td>
            <td>
                <p>报价单位：${esc(companyProfile.name)}</p>
                <p>单位地址：${esc(companyProfile.address)}</p>
                <p>联系人：${esc(companyProfile.contact)}</p>
                <p>联系方式：${esc(companyProfile.phone)}</p>
            </td>
        </tr>
    </table>
    <p class="intro">我司能与贵公司合作，感到十分荣幸，我司必尽力保证产品质量。贵司所需产品报价如下：</p>
    <table class="table">
        <thead>
            <tr>
                <th style="width: 6%;">序号</th>
                <th style="width: 17%;">产品名称</th>
                <th style="width: 14%;">详情规格1</th>
                <th style="width: 14%;">详情规格2</th>
                <th style="width: 7%;">单位</th>
                <th style="width: 8%;">数量</th>
                <th style="width: 10%;">单价</th>
                <th style="width: 12%;">金额</th>
                <th style="width: 12%;">备注</th>
            </tr>
        </thead>
        <tbody>
            ${rows}
            <tr>
                <td colspan="7" class="total-label">合计：</td>
                <td>&yen;${Number(data.total_amount).toFixed(2)}</td>
                <td></td>
            </tr>
        </tbody>
    </table>
    <div class="notes">
        <p>相关说明：${esc(data.delivery_note)}</p>
        <p>相关开票说明：</p>
        <p class="pre">${esc(data.invoice_note)}</p>
    </div>
    <div class="sign">
        <p>${esc(companyProfile.name)}</p>
        <p>${esc(cnDate(data.quote_date))}</p>
    </div>
</div>
</body>
</html>`;
}

/** 无头浏览器单例,避免每次生成PDF重复启动进程 */
let browserPromise: Promise<Browser> | null = null;

/**
 * 获取(或启动)共享无头浏览器实例。
 * channel 为 chrome 时使用本机已安装的 Google Chrome,不再启动 puppeteer 自带的 Chromium。
 * Windows 会依次查找 Program Files、Program Files (x86) 和 LocalAppData 下的 chrome.exe。
 */
async function getBrowser(): Promise<Browser> {
    if (!browserPromise) {
        browserPromise = puppeteer
            .launch({
                headless: true,
                channel: 'chrome',
                args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
            })
            .catch((error: unknown) => {
                browserPromise = null;
                throw error;
            });
    }
    return browserPromise;
}

/**
 * 将 HTML 渲染为 A4 PDF Buffer
 *
 * @param html 报价单完整 HTML
 */
export async function generateQuotePdfBuffer(html: string): Promise<Buffer> {
    const browser = await getBrowser();
    const page = await browser.newPage();
    try {
        await page.setContent(html, { waitUntil: 'load' });
        const pdf = await page.pdf({
            format: 'A4',
            printBackground: true,
            margin: { top: '12mm', bottom: '12mm', left: '14mm', right: '14mm' },
        });
        return Buffer.from(pdf);
    } finally {
        await page.close();
    }
}
