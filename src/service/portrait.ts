import { fetchApi } from '@/utils/http';

// msg-etl 指标数据服务
const MSG_ETL_PREFIX = '/trpc.ocmanager.msg_etl.Metrics';
// footstone 指标元数据服务
const METRICS_META_PREFIX = '/trpc.ocmanager.footstone.MetricsMeta';
// footstone 收藏夹服务
const USER_PREFIX = '/trpc.ocmanager.footstone.UserFavorite';

export default {
  // -------- 整机指标数据（msg-etl） --------

  fetchListMetricsMeta(params) { // 获取指标元数据列表（由 footstone 提供）
    return fetchApi({
      url: `${METRICS_META_PREFIX}/ListMetricsMeta`,
      method: 'post',
      params,
    });
  },

  fetchListMetricsData(params) { // 获取整机指标时序数据（按 interval 降采样）
    // 注意：同 service 下的 ListMetricsData 是行级分页查询，由 footstone 内部 tRPC 调用，
    // 与本接口（前端 HTTP JSON 时序查询）语义不同，不要混用。
    return fetchApi({
      url: `${MSG_ETL_PREFIX}/ListMetricsSeries`,
      method: 'post',
      params,
    });
  },

  fetchListMetricTagValue(params) { // 获取子维度标签值
    return fetchApi({
      url: `${MSG_ETL_PREFIX}/ListMetricTagValue`,
      method: 'post',
      params,
    });
  },

  // -------- 收藏夹（footstone.UserFavorite） --------

  fetchListFavorites(params) { // 获取指标收藏列表
    return fetchApi({
      url: `${USER_PREFIX}/ListFavorites`,
      method: 'post',
      params,
    });
  },

  updateListFavorites(params) { // 更新指标收藏
    return fetchApi({
      url: `${USER_PREFIX}/ModifyFavorite`,
      method: 'post',
      params,
    });
  },
}
