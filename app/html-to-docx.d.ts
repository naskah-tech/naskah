declare module "html-to-docx" {
  interface HtmlToDocxOptions {
    pageSize?: {
      width: number;
      height: number;
    };
    margins?: {
      top?: number;
      right?: number;
      bottom?: number;
      left?: number;
    };
  }

  function HTMLtoDOCX(
    html: string,
    header?: string | null,
    options?: HtmlToDocxOptions
  ): Promise<Blob | ArrayBuffer>;

  export default HTMLtoDOCX;
}