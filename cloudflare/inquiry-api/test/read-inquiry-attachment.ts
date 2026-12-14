import { strFromU8, unzipSync } from "fflate";
import { expect } from "vitest";

// 解包从邮件发送绑定收到的真实字节，不复用生成器或其转义代码。
export function readInquiryAttachment(mail: EmailMessageBuilder, requestId: string) {
  expect(mail.subject).toBe("New sourcing inquiry " + requestId);
  expect(mail.text).toContain("Request ID: " + requestId);
  expect(mail.html).toContain(requestId);
  expect(mail.attachments).toHaveLength(1);
  const [attachment] = mail.attachments!;
  if (!attachment) throw new Error("缺少询价附件");
  expect(attachment).toMatchObject({
    filename: requestId + ".xlsx",
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    disposition: "attachment",
  });
  const body = attachment.content;
  const bytes = typeof body === "string" ? Uint8Array.from(atob(body), c => c.charCodeAt(0))
    : ArrayBuffer.isView(body) ? new Uint8Array(body.buffer, body.byteOffset, body.byteLength)
    : new Uint8Array(body);
  const parts = unzipSync(bytes);
  const xml = (key: string) => {
    const part = parts[key];
    if (!part) throw new Error("Excel 包缺少 " + key);
    return strFromU8(part);
  };
  expect(xml("[Content_Types].xml")).toContain("spreadsheetml.sheet.main+xml");
  expect(xml("_rels/.rels")).toContain('Target="xl/workbook.xml"');
  expect(xml("xl/workbook.xml")).toContain('name="客户询价单"');
  expect(xml("xl/_rels/workbook.xml.rels")).toContain('Target="worksheets/sheet1.xml"');
  const sheet = xml("xl/worksheets/sheet1.xml");
  expect(sheet).not.toMatch(/<(?:f|hyperlinks|sheetProtection)\b/);
  expect(Object.keys(parts).join("\n")).not.toMatch(/vbaProject|externalLinks/i);
  for (const path of Object.keys(parts).filter(path => path.endsWith(".rels"))) {
    expect(xml(path)).not.toMatch(/TargetMode=["']External["']/i);
  }
  // 模板使用内联文本（不是数值或公式）；解析 XML 实体后按单元格地址读取。
  const values = new Map<string, string>();
  for (const node of sheet.matchAll(/<c\b([^>]*?)(?:\s*\/>|>([\s\S]*?)<\/c>)/g)) {
    const attr = node[1]!;
    const address = /\br="([A-Z]+[0-9]+)"/.exec(attr)?.[1];
    if (!address) throw new Error("单元格缺少地址");
    const value = node[2]?.match(/<t(?:\s+[^>]*)?>([\s\S]*?)<\/t>/)?.[1] ?? "";
    if (value) expect(attr).toContain('t="inlineStr"');
    values.set(address, value.replace(/&(lt|gt|amp|quot|apos);/g, (_, key: string) =>
      ({ lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" })[key as "lt"|"gt"|"amp"|"quot"|"apos"]!,
    ).replace(/_x([\da-f]{4})_/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))));
  }
  const fields = new Map<string, string>();
  for (const [address, label] of values) {
    if (address.startsWith("A")) fields.set(label, values.get("B" + address.slice(1)) ?? "");
  }
  expect(fields.get("询价编号")).toBe(requestId);
  const listSheet = parts["xl/worksheets/sheet2.xml"] ? xml("xl/worksheets/sheet2.xml") : null;
  if (listSheet) {
    expect(xml("[Content_Types].xml")).toContain("/xl/worksheets/sheet2.xml");
    expect(xml("xl/workbook.xml")).toContain('name="商品清单"');
    expect(xml("xl/_rels/workbook.xml.rels")).toContain('Target="worksheets/sheet2.xml"');
  }
  return { fields, sheet, listSheet };
}
