"use client";
import { Download, Printer } from "lucide-react";
export function ReportActions({ month }: { month: string }) {
  return <div className="no-print flex gap-2">
    <a href={`/api/report/xlsx?month=${month}`} aria-label="ייצוא לקובץ" className="button-secondary !px-3 sm:!px-4"><Download aria-hidden size={18} /><span className="hidden sm:inline">ייצוא לקובץ</span></a>
    <button type="button" onClick={() => window.print()} aria-label="הדפסה" className="button-secondary !px-3 sm:!px-4"><Printer aria-hidden size={18} /><span className="hidden sm:inline">הדפסה</span></button>
  </div>;
}
