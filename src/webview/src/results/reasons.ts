import type { Application, ReviewProject, Unassigned } from '@outboundlens/contracts';

/** Fixed text for what the analyzer says as codes. Nothing here comes from the repository. */

export const APPLICATION_KIND_TEXT: Record<Application['kind'], string> = {
  web: 'Web application or API',
  'azure-functions': 'Azure Functions app',
  worker: 'Worker service',
  desktop: 'Desktop application',
  console: 'Console application',
};

export const APPLICATION_RULE_TEXT: Record<Application['rule'], string> = {
  'app.functions': 'It is an Azure Functions project.',
  'app.web_sdk': 'It uses the web project SDK.',
  'app.worker_sdk': 'It uses the worker project SDK.',
  'app.windowed': 'It builds a windowed program.',
  'app.desktop_ui': 'It builds a program with a desktop user interface.',
  'app.exe': 'It builds an executable program.',
};

export const UNASSIGNED_REASON_TEXT: Record<Unassigned['reason'], string> = {
  no_owning_project: 'No project contains this file.',
  several_projects_in_folder: 'Several projects share its folder.',
  library_not_referenced: 'Nothing runnable references its library.',
  library_shared: 'Several projects use its library, but no application references it.',
  library_configuration: "It comes from a library's configuration file.",
  project_needs_review: 'It belongs to a project that needs review.',
  tooling_project: 'It belongs to a tooling project.',
  attribution_limit: 'The limit on relationships was reached.',
};

export const REVIEW_REASON_TEXT: Record<ReviewProject['reason'], string> = {
  unreadable: 'Its project file could not be read.',
  conditional_output_type: 'Its output type depends on a condition.',
  conditional_tool_setting: 'Whether it is a tool depends on a condition.',
  conditional_functions_setting: 'Whether it is an Azure Functions project depends on a condition.',
  sdk_conflicts_with_output: 'Its SDK builds a program, but its output type is a library.',
  legacy_web_project: 'It is a web project in the old format, which may not run by itself.',
  output_type_not_read: 'Its output type may be set in a file that is not read.',
  unknown_project_type: 'Its settings do not show what kind of project it is.',
};
