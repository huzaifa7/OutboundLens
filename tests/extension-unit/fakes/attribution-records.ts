import type {
  Application,
  Attribution,
  ExternalDependency,
  ReviewProject,
  Unassigned,
} from '@outboundlens/contracts';

/** One of each attribution record, referring to each other and to `findingId`. */
export function attributionRecords(findingId: string) {
  const application: Application = {
    id: 'a'.repeat(32),
    name: 'Shop.Api',
    kind: 'web',
    workspaceFolder: 0,
    projectPath: 'src/Shop.Api/Shop.Api.csproj',
    rule: 'app.web_sdk',
  };
  const reviewProject: ReviewProject = {
    id: 'b'.repeat(32),
    name: 'Shop.Host',
    workspaceFolder: 0,
    projectPath: 'src/Shop.Host/Shop.Host.csproj',
    reason: 'conditional_output_type',
  };
  const dependency: ExternalDependency = {
    id: 'd'.repeat(32),
    origin: 'configuration',
    category: 'other',
    unresolved: false,
  };
  const attribution: Attribution = {
    applicationId: application.id,
    dependencyId: dependency.id,
    via: 'own',
    findingIds: [findingId],
  };
  const unassigned: Unassigned = {
    dependencyId: dependency.id,
    status: 'unattributed',
    reason: 'no_owning_project',
    findingIds: [findingId],
  };
  return { application, reviewProject, dependency, attribution, unassigned };
}
