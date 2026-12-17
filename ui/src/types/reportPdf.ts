export type TReportPdfColumn = {
  label: string;
  align?: "left" | "right";
};

export type TReportPdfSection = {
  heading: string;
  columns: TReportPdfColumn[];
  rows: string[][];
  foot?: string[];
};

export type TReportPdfSpec = {
  title: string;
  subtitle: string;
  orientation: "portrait" | "landscape";
  sections: TReportPdfSection[];
};
