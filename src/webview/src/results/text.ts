import type { ConfigurationFinding, ExternalDependency } from '@outboundlens/contracts';

export const KIND_TEXT: Record<ConfigurationFinding['kind'], string> = {
  web_address: 'Web address',
  connection_string: 'Connection string',
  service_uri: 'Service address',
  host_port: 'Host',
  broker_address: 'Message broker',
  storage_endpoint: 'Storage',
  unknown: 'Unknown',
};

export const MATCHED_TEXT = 'Matched by setting name';

export const MATCHED_NOTE =
  'Matched by setting name means a settings file defines the setting this code reads. ' +
  'Another source may override it when the application runs.';

/** The status of a configuration finding or a source reference, in words. */
export const STATUS_TEXT: Record<ConfigurationFinding['status'], string> = {
  confirmed: 'Confirmed',
  inferred: 'Inferred',
  unresolved: 'Unresolved',
};

export const CATEGORY_TEXT: Record<ExternalDependency['category'], string> = {
  'http-api': 'HTTP/API',
  database: 'Database',
  messaging: 'Messaging',
  cache: 'Cache',
  storage: 'Storage',
  other: 'Other / Unclassified',
};

export const PRODUCT_TEXT: Record<NonNullable<ExternalDependency['product']>, string> = {
  'sql-server': 'SQL Server',
  'azure-sql': 'Azure SQL Database',
  postgresql: 'PostgreSQL',
  'azure-postgresql': 'Azure Database for PostgreSQL',
  mysql: 'MySQL',
  'azure-mysql': 'Azure Database for MySQL',
  oracle: 'Oracle Database',
  mongodb: 'MongoDB',
  'mongodb-atlas': 'MongoDB Atlas',
  'cosmos-db': 'Azure Cosmos DB',
  redis: 'Redis',
  'azure-redis': 'Azure Cache for Redis',
  rabbitmq: 'RabbitMQ',
  'azure-service-bus': 'Azure Service Bus',
  'azure-event-hubs': 'Azure Event Hubs',
  kafka: 'Apache Kafka',
  'amazon-sqs': 'Amazon SQS',
  'azure-blob': 'Azure Blob Storage',
  'azure-queue': 'Azure Queue Storage',
  'azure-table': 'Azure Table Storage',
  'azure-files': 'Azure Files',
  'amazon-s3': 'Amazon S3',
};
