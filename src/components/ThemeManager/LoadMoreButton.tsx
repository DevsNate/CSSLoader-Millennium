import { DialogButton } from "decky-frontend-lib";
import { useState, Dispatch, SetStateAction } from "react";
import { ThemeQueryRequest, ThemeQueryResponse } from "../../apiTypes";
import { getThemes } from "../../api";

export function LoadMoreButton({
  fetchPath = "/themes",
  origSearchOpts,
  themeArr,
  themeArrVarName,
  setSnapIndex = undefined,
}: {
  fetchPath: string;
  origSearchOpts: ThemeQueryRequest;
  themeArrVarName: string;
  themeArr: ThemeQueryResponse;
  setSnapIndex?: Dispatch<SetStateAction<number>>;
}) {
  const [loading, setLoading] = useState(false);

  async function loadMore() {
    setLoading(true);
    try {
      await getThemes(origSearchOpts, fetchPath, themeArrVarName, setSnapIndex ?? (() => {}),
        fetchPath !== "/themes", themeArr);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {themeArr.items.length < themeArr.total ? (
        <>
          <DialogButton onClick={loadMore} disabled={loading}>
            Load More
          </DialogButton>
        </>
      ) : null}
    </>
  );
}
