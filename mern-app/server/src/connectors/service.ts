import { env } from "../config/env.js";
import { decryptValue, encryptValue } from "../crypto/aes.js";
import { ConnectionModel } from "../db/models/Connection.js";
import { SchemaCatalogModel } from "../db/models/SchemaCatalog.js";
import {
  type ConnectorType,
  type DatabaseConnector,
  type DbConnectionConfig,
  tablesToXml,
} from "./base.js";
import { MSSQLConnector } from "./mssql.js";
import { MySQLConnector } from "./mysql.js";
import { PostgresConnector } from "./postgres.js";
import { SQLiteConnector } from "./sqlite.js";
import { type ActiveTunnel, openSshTunnel } from "./tunnel.js";
import { normalizeConnectionConfig } from "./uriParser.js";

function defaultPortForType(connectorType: ConnectorType): number {
  switch (connectorType) {
    case "postgres":
      return 5432;
    case "mysql":
      return 3306;
    case "mssql":
      return 1433;
    case "sqlite":
      return 0;
  }
}

function createConnector(
  connectorType: ConnectorType,
  config: DbConnectionConfig
): DatabaseConnector {
  switch (connectorType) {
    case "postgres":
      return new PostgresConnector(config);
    case "mysql":
      return new MySQLConnector(config);
    case "sqlite":
      return new SQLiteConnector(config);
    case "mssql":
      return new MSSQLConnector(config);
  }
}

async function withConnector<T>(
  connectorType: ConnectorType,
  rawConfig: DbConnectionConfig,
  fn: (connector: DatabaseConnector) => Promise<T>
): Promise<T> {
  const normalized = normalizeConnectionConfig(connectorType, rawConfig);
  let tunnel: ActiveTunnel | null = null;
  let effectiveConfig = normalized;

  if (
    normalized.ssh?.enabled &&
    connectorType !== "sqlite" &&
    normalized.ssh.host &&
    normalized.ssh.username
  ) {
    const remoteHost = normalized.host || "127.0.0.1";
    const remotePort =
      normalized.port || defaultPortForType(connectorType);
    tunnel = await openSshTunnel(normalized.ssh, remoteHost, remotePort);
    effectiveConfig = {
      ...normalized,
      host: tunnel.localHost,
      port: tunnel.localPort,
    };
  }

  const connector = createConnector(connectorType, effectiveConfig);
  try {
    return await fn(connector);
  } finally {
    await connector.close().catch(() => undefined);
    await tunnel?.close().catch(() => undefined);
  }
}

export const connectionService = {
  encryptConfig(config: DbConnectionConfig): string {
    return encryptValue(env.encryptionKey, JSON.stringify(config));
  },

  decryptConfig(token: string): DbConnectionConfig {
    return JSON.parse(decryptValue(env.encryptionKey, token)) as DbConnectionConfig;
  },

  async getConnectionConfig(
    connectionId: string,
    apiKeyId?: string
  ): Promise<{ connectorType: ConnectorType; config: DbConnectionConfig }> {
    const filter: Record<string, unknown> = {
      _id: connectionId,
      isActive: true,
    };
    if (apiKeyId) {
      filter.apiKeyId = apiKeyId;
    }
    const doc = await ConnectionModel.findOne(filter).lean();
    if (!doc) {
      throw new Error(`Connection ${connectionId} not found`);
    }
    return {
      connectorType: doc.connectorType as ConnectorType,
      config: this.decryptConfig(doc.encryptedConfig),
    };
  },

  async getConnectionType(
    connectionId: string,
    apiKeyId?: string
  ): Promise<ConnectorType> {
    const filter: Record<string, unknown> = {
      _id: connectionId,
      isActive: true,
    };
    if (apiKeyId) {
      filter.apiKeyId = apiKeyId;
    }
    const doc = await ConnectionModel.findOne(filter)
      .select("connectorType")
      .lean();
    if (!doc) {
      throw new Error(`Connection ${connectionId} not found`);
    }
    return doc.connectorType as ConnectorType;
  },

  async executeQuery(
    connectionId: string,
    query: string,
    apiKeyId?: string
  ) {
    const { connectorType, config } = await this.getConnectionConfig(
      connectionId,
      apiKeyId
    );
    return withConnector(connectorType, config, (c) =>
      c.executeQuery(query, 50)
    );
  },

  async introspectSchema(
    connectionId: string,
    apiKeyId?: string
  ): Promise<string> {
    const { connectorType, config } = await this.getConnectionConfig(
      connectionId,
      apiKeyId
    );
    return withConnector(connectorType, config, async (c) => {
      const tables = await c.introspectSchema();
      return tablesToXml(tables);
    });
  },

  async testConnectionById(
    connectionId: string,
    apiKeyId?: string
  ): Promise<boolean> {
    const { connectorType, config } = await this.getConnectionConfig(
      connectionId,
      apiKeyId
    );
    return withConnector(connectorType, config, (c) => c.testConnection());
  },

  async testConnectionDirect(
    connectorType: ConnectorType,
    config: DbConnectionConfig
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      await withConnector(connectorType, config, (c) =>
        c.executeQuery("SELECT 1")
      );
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[connector:${connectorType}] Connection test failed:`, msg);
      return { ok: false, error: msg };
    }
  },

  async getCachedSchema(connectionId: string): Promise<string | null> {
    const doc = await SchemaCatalogModel.findOne({ connectionId }).lean();
    return doc?.schemaXml ?? null;
  },

  async refreshSchema(
    connectionId: string,
    apiKeyId?: string
  ): Promise<string> {
    const schemaXml = await this.introspectSchema(connectionId, apiKeyId);
    await SchemaCatalogModel.findOneAndUpdate(
      { connectionId },
      { schemaXml, introspectedAt: new Date() },
      { upsert: true, new: true }
    );
    return schemaXml;
  },
};
