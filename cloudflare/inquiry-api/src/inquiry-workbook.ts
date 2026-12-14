import { strToU8, zipSync } from "fflate";

// 只允许导出跟单需要的字段；不要遍历原始请求或序列化整个载荷。
export interface InquiryLine {
  product: string;
  referenceUrl: string;
  quantity: string;
}

interface WorkbookFields extends InquiryLine {
  locale: string;
  company: string;
  contact: string;
  additionalProducts: InquiryLine[];
  overallQuantity: string;
  category: string;
  budget: string;
  market: string;
  note: string;
  estimate: string;
}

const xmlHeader = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const spreadsheet = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const relationships = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRels = "http://schemas.openxmlformats.org/package/2006/relationships";
const styles = `<styleSheet xmlns="${spreadsheet}">
  <fonts count="2"><font><sz val="11"/><name val="SimSun"/></font><font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="SimSun"/></font></fonts>
  <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF14595A"/><bgColor indexed="64"/></patternFill></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function cellText(value: string): string {
  // Excel 会把字面量 _x0041_ 等解释为转义序列，先保护其下划线。
  // XML 1.0 不接受孤立代理项或以下字符；保留所有合法 Unicode、制表和换行。
  return value.replace(/_(?=x[0-9a-f]{4}_)/gi, "_x005F_")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/gu, "\uFFFD")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/\r/g, "&#13;");
}

function cell(address: string, value: string, style: number): string {
  // 空值保留真正的空单元格；非空值永远是文本，不推断公式、超链接或电话号码。
  return value ? `<c r="${address}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${cellText(value)}</t></is></c>`
    : `<c r="${address}" s="${style}"/>`;
}

export function inquiryWorkbookAttachment(fields: WorkbookFields, requestId: string, receivedAt: string): EmailAttachment {
  // 单元素行是分区标题；两元素行是可编辑键值对。
  const quantities: [string, string][] = [];
  if (fields.overallQuantity) quantities.push(["整单预计总量（不计入分项）", fields.overallQuantity]);
  quantities.push(fields.overallQuantity || fields.additionalProducts.length
    ? ["商品 1 数量", fields.quantity || "待分配"] : ["数量", fields.quantity]);
  const rows: ([string] | [string, string])[] = [
    ["客户询价单"], ["询价编号", requestId], ["接收时间（UTC）", receivedAt], ["客户语言", fields.locale],
    ["客户资料"], ["姓名或公司", fields.company], ["联系方式", fields.contact],
    ["采购需求"], ["产品", fields.product], ["产品链接", fields.referenceUrl], ["产品类别", fields.category],
    ...quantities,
    ["预算", fields.budget], ["目标市场", fields.market],
    ["客户备注", fields.note], ["计算器估算", fields.estimate],
    ["内部跟进"], ["负责人", ""], ["报价", ""], ["跟进状态", ""],
  ];
  const sheetData = rows.map((row, i) => {
    const n = i + 1;
    const section = row.length === 1;
    const style = section ? 2 : 1;
    return `<row r="${n}"${section ? ' ht="24" customHeight="1"' : ""}>` +
      cell(`A${n}`, row[0], style) + cell(`B${n}`, row[1] ?? "", style) + "</row>";
  }).join("");

  // 最小独立 OOXML 工作簿，无宏、公式、外部链接、原始上传物或公共下载地址。
  const parts: Record<string, string> = {
    "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="${packageRels}"><Relationship Id="rId1" Type="${relationships}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${spreadsheet}" xmlns:r="${relationships}"><sheets><sheet name="客户询价单" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${packageRels}"><Relationship Id="rId1" Type="${relationships}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${relationships}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": styles,
    "xl/worksheets/sheet1.xml": `<worksheet xmlns="${spreadsheet}"><sheetFormatPr defaultRowHeight="18"/><cols><col min="1" max="1" width="24" customWidth="1"/><col min="2" max="2" width="78" customWidth="1"/></cols><sheetData>${sheetData}</sheetData></worksheet>`,
  };
  if (fields.additionalProducts.length) {
    // 同一附件的第二个工作表：一行一个商品，首项直接复用原有字段。
    const data = [
      ["序号", "产品", "数量及单位", "产品链接", "询价编号"],
      ...[fields, ...fields.additionalProducts].map((item, index) =>
        [String(index + 1), item.product, item.quantity, item.referenceUrl, requestId]),
    ].map((values, i) => {
      const columns = values.map((value, index) =>
        cell(String.fromCharCode(65 + index) + (i + 1), value, i === 0 ? 2 : 1)).join("");
      return `<row r="${i + 1}" ht="${i === 0 ? 24 : 48}" customHeight="1">${columns}</row>`;
    }).join("");
    parts["[Content_Types].xml"] = parts["[Content_Types].xml"]!.replace("</Types>",
      '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
    parts["xl/workbook.xml"] = parts["xl/workbook.xml"]!.replace("</sheets>",
      '<sheet name="商品清单" sheetId="2" r:id="rId3"/></sheets>');
    parts["xl/_rels/workbook.xml.rels"] = parts["xl/_rels/workbook.xml.rels"]!.replace("</Relationships>",
      `<Relationship Id="rId3" Type="${relationships}/worksheet" Target="worksheets/sheet2.xml"/></Relationships>`);
    parts["xl/worksheets/sheet2.xml"] = `<worksheet xmlns="${spreadsheet}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${
      [9, 38, 24, 65, 43].map((width, i) => `<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`).join("")
    }</cols><sheetData>${data}</sheetData><autoFilter ref="A1:E${fields.additionalProducts.length + 2}"/></worksheet>`;
  }
  const content = zipSync(Object.fromEntries(Object.entries(parts).map(([name, xml]) => [name, strToU8(xmlHeader + xml)])), { level: 1 });
  return { filename: requestId + ".xlsx", type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", disposition: "attachment", content };
}
