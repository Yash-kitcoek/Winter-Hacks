// Shared test helpers: in-memory DynamoDB stand-in and API Gateway JWT events.
import * as c from "./core.mjs";

const KEYS = {
  [c.T.inv]: "inventoryId",
  [c.T.req]: "requestId",
  [c.T.del]: "deliveryId",
  [c.T.risk]: "shelterId",
  [c.T.vol]: "volunteerId",
  [c.T.sim]: "simulationId",
  [c.T.audit]: "auditId",
};

export function createMemoryDb() {
  const tables = new Map([
    [c.T.inv, new Map()],
    [c.T.req, new Map()],
    [c.T.del, new Map()],
    [c.T.risk, new Map()],
    [c.T.vol, new Map()],
    [c.T.sim, new Map()],
    [c.T.audit, new Map()],
  ]);

  function applyUpdate(item, u) {
    const names = u.ExpressionAttributeNames || {};
    const vals = u.ExpressionAttributeValues || {};
    if (u.ConditionExpression) {
      for (const clause of u.ConditionExpression.split(" AND ").map((s) => s.trim())) {
        let m = clause.match(/^(#f\d+)\s*=\s*(:v\d+)$/);
        if (m) {
          if (item?.[names[m[1]]] !== vals[m[2]]) {
            const err = new Error("Condition failed");
            err.name = "TransactionCanceledException";
            err.CancellationReasons = [{ Code: "ConditionalCheckFailed" }];
            throw err;
          }
          continue;
        }
        m = clause.match(/^(#f\d+)\s*>=\s*(:v\d+)$/);
        if (m && (item?.[names[m[1]]] ?? 0) < vals[m[2]]) {
          const err = new Error("Condition failed");
          err.name = "TransactionCanceledException";
          err.CancellationReasons = [{ Code: "ConditionalCheckFailed" }];
          throw err;
        }
      }
    }
    const next = { ...item };
    const expr = u.UpdateExpression.replace(/^SET\s+/, "");
    for (const part of expr.split(",").map((s) => s.trim())) {
      const addMatch = part.match(/^(#f\d+)\s*=\s*(#f\d+)\s*\+\s*(:v\d+)$/);
      if (addMatch) {
        const field = names[addMatch[1]];
        next[field] = (next[field] ?? 0) + vals[addMatch[3]];
        continue;
      }
      const setMatch = part.match(/^(#f\d+)\s*=\s*(:v\d+)$/);
      if (setMatch) next[names[setMatch[1]]] = vals[setMatch[2]];
    }
    return next;
  }

  return {
    __hasAuditTable: true,
    tables,
    async send(cmd) {
      const name = cmd.constructor.name;
      const input = cmd.input;
      if (name === "GetCommand") {
        const item = tables.get(input.TableName).get(input.Key[KEYS[input.TableName]]);
        return { Item: item ? structuredClone(item) : undefined };
      }
      if (name === "PutCommand") {
        const t = tables.get(input.TableName);
        const kf = KEYS[input.TableName];
        if (input.ConditionExpression?.includes("attribute_not_exists") && t.has(input.Item[kf])) {
          const err = new Error("ConditionalCheckFailed");
          err.name = "ConditionalCheckFailedException";
          throw err;
        }
        t.set(input.Item[kf], structuredClone(input.Item));
        return {};
      }
      if (name === "ScanCommand") {
        return { Items: Array.from(tables.get(input.TableName).values()).map((x) => structuredClone(x)) };
      }
      if (name === "TransactWriteCommand") {
        const staged = new Map();
        for (const [k, v] of tables.entries()) {
          staged.set(k, new Map(Array.from(v.entries()).map(([ik, iv]) => [ik, structuredClone(iv)])));
        }
        for (const txItem of input.TransactItems) {
          if (txItem.Put) {
            const { TableName, Item, ConditionExpression } = txItem.Put;
            const t = staged.get(TableName);
            const kf = KEYS[TableName];
            if (ConditionExpression?.includes("attribute_not_exists") && t.has(Item[kf])) {
              const err = new Error("ConditionalCheckFailed");
              err.name = "TransactionCanceledException";
              err.CancellationReasons = [{ Code: "ConditionalCheckFailed" }];
              throw err;
            }
            t.set(Item[kf], structuredClone(Item));
          } else if (txItem.Update) {
            const u = txItem.Update;
            const t = staged.get(u.TableName);
            const existing = t.get(u.Key[KEYS[u.TableName]]);
            if (!existing) {
              const err = new Error("Missing");
              err.name = "TransactionCanceledException";
              err.CancellationReasons = [{ Code: "ConditionalCheckFailed" }];
              throw err;
            }
            t.set(u.Key[KEYS[u.TableName]], applyUpdate(existing, u));
          }
        }
        for (const [k, v] of staged.entries()) tables.set(k, v);
        return {};
      }
      throw new Error(`Unsupported command: ${name}`);
    },
  };
}

export function jwtEvent(routeKey, { sub = "user_1", groups = [], body, pathParameters } = {}) {
  return {
    routeKey,
    pathParameters,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    requestContext: {
      authorizer: { jwt: { claims: { sub, "cognito:groups": groups } } },
    },
  };
}

