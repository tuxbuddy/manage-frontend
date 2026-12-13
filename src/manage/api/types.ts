// manage-service API 公共类型（issue #1 拆分）。
//
// 只放跨领域共享的契约类型；领域私有类型跟随各自的领域模块。

/** 统一分页信封：列表类接口一律返回 { list, total, page, page_size }。 */
export interface PageData<T> {
  list: T[];
  total: number;
  page: number;
  page_size: number;
}
