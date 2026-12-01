import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

interface Props {
  page: number;
  setPage: (n: number) => void;
  hasMore: boolean;
  pageSize?: number;
  total?: number;
}

export function Pagination({ page, setPage, hasMore, pageSize = 25, total }: Props) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-between gap-2 py-2">
      <div className="text-sm text-muted-foreground">
        {t("common.page")} {page + 1} · {pageSize} {t("common.perPage")}
        {typeof total === "number" && ` · ${total} ${t("common.records")}`}
      </div>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page === 0}
          onClick={() => setPage(page - 1)}
        >
          {t("common.previous")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!hasMore}
          onClick={() => setPage(page + 1)}
        >
          {t("common.next")}
        </Button>
      </div>
    </div>
  );
}
