export function generateParamStr(origSearchOpts: any, filterPrepend: string = "") {
  // This can be done with 'new URLSearchParams(obj)' but I want more control
  const searchOpts = Object.assign({}, origSearchOpts);
  if (filterPrepend) {
    searchOpts.filters = filterPrepend + searchOpts.filters;
  }
  // Millennium: preserve literal &, #, + and Unicode in user queries.
  return "?" + Object.keys(searchOpts)
    .filter(key => searchOpts[key])
    .map(key => encodeURIComponent(key) + "=" + encodeURIComponent(searchOpts[key]))
    .join("&");
}
