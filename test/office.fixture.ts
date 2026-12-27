import JSZip from 'jszip';

// Minimal OOXML packages, including the relationships used to locate slides and sheets.
export async function officeDocument(extension:'docx'|'xlsx'|'pptx') {
  const zip = new JSZip();
  const ns = 'http://schemas.openxmlformats.org';
  const rel = `${ns}/officeDocument/2006/relationships`;
  const types:string[] = [];
  function link(path:string, type:string, target:string) {
    zip.file(path, `<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${type}" Target="${target}"/></Relationships>`);
  }
  function part(path:string, type:string, xml:string) {
    types.push(`<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`);
    zip.file(path,xml);
  }
  if (extension==='docx') {
    link('_rels/.rels','officeDocument','word/document.xml');
    part('word/document.xml','wordprocessingml.document.main',`<w:document xmlns:w="${ns}/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Chrona docx</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="12240" w:h="15840"/></w:sectPr></w:body></w:document>`);
  } else if (extension==='xlsx') {
    const sheet = `${ns}/spreadsheetml/2006/main`;
    link('_rels/.rels','officeDocument','xl/workbook.xml');
    link('xl/_rels/workbook.xml.rels','worksheet','worksheets/sheet1.xml');
    part('xl/workbook.xml','spreadsheetml.sheet.main',`<workbook xmlns="${sheet}" xmlns:r="${rel}"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>`);
    part('xl/worksheets/sheet1.xml','spreadsheetml.worksheet',`<worksheet xmlns="${sheet}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Chrona xlsx</t></is></c></row></sheetData></worksheet>`);
  } else {
    const ppt = `${ns}/presentationml/2006/main`;
    link('_rels/.rels','officeDocument','ppt/presentation.xml');
    link('ppt/_rels/presentation.xml.rels','slide','slides/slide1.xml');
    part('ppt/presentation.xml','presentationml.presentation.main',`<p:presentation xmlns:p="${ppt}" xmlns:r="${rel}"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:sldSz cx="9144000" cy="6858000"/></p:presentation>`);
    part('ppt/slides/slide1.xml','presentationml.slide',`<p:sld xmlns:p="${ppt}" xmlns:a="${ns}/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="100000" y="100000"/><a:ext cx="5000000" cy="1000000"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:p><a:r><a:t>Chrona pptx</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`);
  }
  zip.file('[Content_Types].xml',`<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${types.join('')}</Types>`);
  return zip.generateAsync({type:'uint8array'});
}
