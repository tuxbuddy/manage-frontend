// 由 scripts/gen-api-client.mjs 从 manage-service idl/http/repository.proto 生成，禁止手改。
// 生成产物标记：GENERATED-BY-GEN-API-CLIENT（漂移守卫与 lint/格式化豁免依赖此注释块）。
// 再生成：npm run gen:api-client；漂移守卫见 src/manage/api/repository.idl-drift.test.ts。

// eslint-disable

import type {
  AckRepositoryConfigReq,
  AckRepositoryConfigResp,
  CreateDistributionReq,
  CreateDistributionResp,
  CreateRepositoryReq,
  CreateRepositoryResp,
  CreateSourceReq,
  CreateSourceResp,
  GetNodeConfigReq,
  GetNodeConfigResp,
  GetRepositoryReq,
  GetRepositoryResp,
  ListAgentRepositoryConfigsReq,
  ListAgentRepositoryConfigsResp,
  ListDistributionsReq,
  ListDistributionsResp,
  ListPackagesReq,
  ListPackagesResp,
  ListRepositoriesReq,
  ListRepositoriesResp,
  ListRevisionsReq,
  ListRevisionsResp,
  ListSourcesReq,
  ListSourcesResp,
  ListTasksReq,
  ListTasksResp,
  PublishRepositoryReq,
  PublishRepositoryResp,
  TriggerCheckReq,
  TriggerCheckResp,
  TriggerSyncReq,
  TriggerSyncResp,
  UpdateRepositoryReq,
  UpdateRepositoryResp,
} from './types';
export interface RepositoryEndpointDescriptor {
  rpc: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  /** hz 路径模板，`:name` 为路径参数占位（与 IDL service 注解逐字一致）。 */
  path: string;
  request: string;
  response: string;
  pathFields: string[];
  queryFields: string[];
  bodyFields: string[];
  rawBodyFields: string[];
  headerFields: string[];
}

export const REPOSITORY_SERVICE_ENDPOINTS: readonly RepositoryEndpointDescriptor[] = [
  {
    rpc: 'CreateRepository',
    method: 'POST',
    path: '/api/v1/projects/:project_id/repositories',
    request: 'CreateRepositoryReq',
    response: 'CreateRepositoryResp',
    pathFields: ['project_id'],
    queryFields: [],
    bodyFields: [
      'name',
      'package_format',
      'arch',
      'mirror_path',
      'description',
      'system_product',
      'product_version',
      'type',
      'gpg_policy',
      'sync_mode',
      'bandwidth_limit_bytes',
      'max_parallel_downloads',
      'metadata_signing_key_ref',
      'allow_upload',
      'primary_storage_node_id',
    ],
    rawBodyFields: [],
    headerFields: [],
  },
  {
    rpc: 'ListRepositories',
    method: 'GET',
    path: '/api/v1/projects/:project_id/repositories',
    request: 'ListRepositoriesReq',
    response: 'ListRepositoriesResp',
    pathFields: ['project_id'],
    queryFields: ['page', 'page_size', 'package_format', 'keyword'],
    bodyFields: [],
    rawBodyFields: [],
    headerFields: [],
  },
  {
    rpc: 'GetRepository',
    method: 'GET',
    path: '/api/v1/repositories/:repository_id',
    request: 'GetRepositoryReq',
    response: 'GetRepositoryResp',
    pathFields: ['repository_id'],
    queryFields: [],
    bodyFields: [],
    rawBodyFields: [],
    headerFields: [],
  },
  {
    rpc: 'UpdateRepository',
    method: 'PATCH',
    path: '/api/v1/repositories/:repository_id',
    request: 'UpdateRepositoryReq',
    response: 'UpdateRepositoryResp',
    pathFields: ['repository_id'],
    queryFields: [],
    bodyFields: [
      'name',
      'description',
      'status',
      'system_product',
      'product_version',
      'type',
      'gpg_policy',
      'sync_mode',
      'bandwidth_limit_bytes',
      'max_parallel_downloads',
      'metadata_signing_key_ref',
      'allow_upload',
      'primary_storage_node_id',
    ],
    rawBodyFields: [],
    headerFields: [],
  },
  {
    rpc: 'CreateSource',
    method: 'POST',
    path: '/api/v1/repositories/:repository_id/sources',
    request: 'CreateSourceReq',
    response: 'CreateSourceResp',
    pathFields: ['repository_id'],
    queryFields: [],
    bodyFields: ['name', 'url'],
    rawBodyFields: [],
    headerFields: [],
  },
  {
    rpc: 'ListSources',
    method: 'GET',
    path: '/api/v1/repositories/:repository_id/sources',
    request: 'ListSourcesReq',
    response: 'ListSourcesResp',
    pathFields: ['repository_id'],
    queryFields: [],
    bodyFields: [],
    rawBodyFields: [],
    headerFields: [],
  },
  {
    rpc: 'TriggerCheck',
    method: 'POST',
    path: '/api/v1/repositories/:repository_id/checks',
    request: 'TriggerCheckReq',
    response: 'TriggerCheckResp',
    pathFields: ['repository_id'],
    queryFields: [],
    bodyFields: [],
    rawBodyFields: [],
    headerFields: [],
  },
  {
    rpc: 'ListTasks',
    method: 'GET',
    path: '/api/v1/repositories/:repository_id/tasks',
    request: 'ListTasksReq',
    response: 'ListTasksResp',
    pathFields: ['repository_id'],
    queryFields: ['page', 'page_size', 'task_type', 'project_id'],
    bodyFields: [],
    rawBodyFields: [],
    headerFields: [],
  },
  {
    rpc: 'TriggerSync',
    method: 'POST',
    path: '/api/v1/repositories/:repository_id/sync',
    request: 'TriggerSyncReq',
    response: 'TriggerSyncResp',
    pathFields: ['repository_id'],
    queryFields: [],
    bodyFields: [],
    rawBodyFields: [],
    headerFields: [],
  },
  {
    rpc: 'ListPackages',
    method: 'GET',
    path: '/api/v1/repositories/:repository_id/packages',
    request: 'ListPackagesReq',
    response: 'ListPackagesResp',
    pathFields: ['repository_id'],
    queryFields: ['page', 'page_size', 'keyword'],
    bodyFields: [],
    rawBodyFields: [],
    headerFields: [],
  },
  {
    rpc: 'PublishRepository',
    method: 'POST',
    path: '/api/v1/repositories/:repository_id/publish',
    request: 'PublishRepositoryReq',
    response: 'PublishRepositoryResp',
    pathFields: ['repository_id'],
    queryFields: [],
    bodyFields: [],
    rawBodyFields: [],
    headerFields: [],
  },
  {
    rpc: 'ListRevisions',
    method: 'GET',
    path: '/api/v1/repositories/:repository_id/revisions',
    request: 'ListRevisionsReq',
    response: 'ListRevisionsResp',
    pathFields: ['repository_id'],
    queryFields: ['page', 'page_size'],
    bodyFields: [],
    rawBodyFields: [],
    headerFields: [],
  },
  {
    rpc: 'GetNodeConfig',
    method: 'GET',
    path: '/api/v1/repositories/:repository_id/node-config',
    request: 'GetNodeConfigReq',
    response: 'GetNodeConfigResp',
    pathFields: ['repository_id'],
    queryFields: ['revision'],
    bodyFields: [],
    rawBodyFields: [],
    headerFields: [],
  },
  {
    rpc: 'CreateDistribution',
    method: 'POST',
    path: '/api/v1/repositories/:repository_id/distributions',
    request: 'CreateDistributionReq',
    response: 'CreateDistributionResp',
    pathFields: ['repository_id'],
    queryFields: [],
    bodyFields: ['agent_ids', 'revision'],
    rawBodyFields: [],
    headerFields: [],
  },
  {
    rpc: 'ListDistributions',
    method: 'GET',
    path: '/api/v1/repositories/:repository_id/distributions',
    request: 'ListDistributionsReq',
    response: 'ListDistributionsResp',
    pathFields: ['repository_id'],
    queryFields: ['page', 'page_size'],
    bodyFields: [],
    rawBodyFields: [],
    headerFields: [],
  },
  {
    rpc: 'ListAgentRepositoryConfigs',
    method: 'GET',
    path: '/api/v1/agents/:agent_id/repository-configs',
    request: 'ListAgentRepositoryConfigsReq',
    response: 'ListAgentRepositoryConfigsResp',
    pathFields: ['agent_id'],
    queryFields: [],
    bodyFields: [],
    rawBodyFields: [],
    headerFields: [],
  },
  {
    rpc: 'AckRepositoryConfig',
    method: 'POST',
    path: '/api/v1/agents/:agent_id/repository-configs/:distribution_id/ack',
    request: 'AckRepositoryConfigReq',
    response: 'AckRepositoryConfigResp',
    pathFields: ['agent_id', 'distribution_id'],
    queryFields: [],
    bodyFields: ['status', 'message'],
    rawBodyFields: [],
    headerFields: [],
  },
];

export type CreateRepositoryPathParams = Pick<CreateRepositoryReq, 'project_id'>;
export type CreateRepositoryBody = Pick<
  CreateRepositoryReq,
  | 'name'
  | 'package_format'
  | 'arch'
  | 'mirror_path'
  | 'description'
  | 'system_product'
  | 'product_version'
  | 'type'
  | 'gpg_policy'
  | 'sync_mode'
  | 'bandwidth_limit_bytes'
  | 'max_parallel_downloads'
  | 'metadata_signing_key_ref'
  | 'allow_upload'
  | 'primary_storage_node_id'
>;
export type CreateRepositoryResponse = CreateRepositoryResp;

export type ListRepositoriesPathParams = Pick<ListRepositoriesReq, 'project_id'>;
export type ListRepositoriesQuery = Pick<ListRepositoriesReq, 'page' | 'page_size' | 'package_format' | 'keyword'>;
export type ListRepositoriesResponse = ListRepositoriesResp;

export type GetRepositoryPathParams = Pick<GetRepositoryReq, 'repository_id'>;
export type GetRepositoryResponse = GetRepositoryResp;

export type UpdateRepositoryPathParams = Pick<UpdateRepositoryReq, 'repository_id'>;
export type UpdateRepositoryBody = Pick<
  UpdateRepositoryReq,
  | 'name'
  | 'description'
  | 'status'
  | 'system_product'
  | 'product_version'
  | 'type'
  | 'gpg_policy'
  | 'sync_mode'
  | 'bandwidth_limit_bytes'
  | 'max_parallel_downloads'
  | 'metadata_signing_key_ref'
  | 'allow_upload'
  | 'primary_storage_node_id'
>;
export type UpdateRepositoryResponse = UpdateRepositoryResp;

export type CreateSourcePathParams = Pick<CreateSourceReq, 'repository_id'>;
export type CreateSourceBody = Pick<CreateSourceReq, 'name' | 'url'>;
export type CreateSourceResponse = CreateSourceResp;

export type ListSourcesPathParams = Pick<ListSourcesReq, 'repository_id'>;
export type ListSourcesResponse = ListSourcesResp;

export type TriggerCheckPathParams = Pick<TriggerCheckReq, 'repository_id'>;
export type TriggerCheckResponse = TriggerCheckResp;

export type ListTasksPathParams = Pick<ListTasksReq, 'repository_id'>;
export type ListTasksQuery = Pick<ListTasksReq, 'page' | 'page_size' | 'task_type' | 'project_id'>;
export type ListTasksResponse = ListTasksResp;

export type TriggerSyncPathParams = Pick<TriggerSyncReq, 'repository_id'>;
export type TriggerSyncResponse = TriggerSyncResp;

export type ListPackagesPathParams = Pick<ListPackagesReq, 'repository_id'>;
export type ListPackagesQuery = Pick<ListPackagesReq, 'page' | 'page_size' | 'keyword'>;
export type ListPackagesResponse = ListPackagesResp;

export type PublishRepositoryPathParams = Pick<PublishRepositoryReq, 'repository_id'>;
export type PublishRepositoryResponse = PublishRepositoryResp;

export type ListRevisionsPathParams = Pick<ListRevisionsReq, 'repository_id'>;
export type ListRevisionsQuery = Pick<ListRevisionsReq, 'page' | 'page_size'>;
export type ListRevisionsResponse = ListRevisionsResp;

export type GetNodeConfigPathParams = Pick<GetNodeConfigReq, 'repository_id'>;
export type GetNodeConfigQuery = Pick<GetNodeConfigReq, 'revision'>;
export type GetNodeConfigResponse = GetNodeConfigResp;

export type CreateDistributionPathParams = Pick<CreateDistributionReq, 'repository_id'>;
export type CreateDistributionBody = Pick<CreateDistributionReq, 'agent_ids' | 'revision'>;
export type CreateDistributionResponse = CreateDistributionResp;

export type ListDistributionsPathParams = Pick<ListDistributionsReq, 'repository_id'>;
export type ListDistributionsQuery = Pick<ListDistributionsReq, 'page' | 'page_size'>;
export type ListDistributionsResponse = ListDistributionsResp;

export type ListAgentRepositoryConfigsPathParams = Pick<ListAgentRepositoryConfigsReq, 'agent_id'>;
export type ListAgentRepositoryConfigsResponse = ListAgentRepositoryConfigsResp;

export type AckRepositoryConfigPathParams = Pick<AckRepositoryConfigReq, 'agent_id' | 'distribution_id'>;
export type AckRepositoryConfigBody = Pick<AckRepositoryConfigReq, 'status' | 'message'>;
export type AckRepositoryConfigResponse = AckRepositoryConfigResp;
