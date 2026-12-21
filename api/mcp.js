const { TOOL_DEFINITIONS, executeTool } = require("./tools");
const { denyCreator, verifyAuth } = require("./_auth");

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (!verifyAuth(req)) {
    return res.status(401).json({ error: "No autorizado. Inicia sesión." });
  }
  if (denyCreator(req, res)) return;

  if (req.method === "GET") {
    return res.status(200).json({
      name: "harness-vcard",
      version: "1.0.0",
      protocol: "MCP HTTP JSON-RPC 2.0",
      toolsCount: TOOL_DEFINITIONS.length,
      tools: TOOL_DEFINITIONS.map((t) => ({ name: t.name, description: t.description })),
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const body = req.body || {};
  const { jsonrpc = "2.0", id = null, method, params = {} } = body;

  try {
    if (method === "initialize") {
      return res.status(200).json({
        jsonrpc,
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "harness-vcard", version: "1.0.0" },
        },
      });
    }

    if (method === "notifications/initialized") {
      return res.status(200).json({ jsonrpc, id, result: {} });
    }

    if (method === "tools/list") {
      return res.status(200).json({
        jsonrpc,
        id,
        result: {
          tools: TOOL_DEFINITIONS,
        },
      });
    }

    if (method === "tools/call") {
      const toolName = params.name;
      const toolArgs = params.arguments || {};
      const result = await executeTool(toolName, toolArgs);

      if (result && result.error) {
        return res.status(200).json({
          jsonrpc,
          id,
          result: {
            isError: true,
            content: [{ type: "text", text: JSON.stringify(result) }],
          },
        });
      }

      // Omit huge base64 strings from MCP text summary if needed, or keep structured result
      return res.status(200).json({
        jsonrpc,
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(result) }],
        },
      });
    }

    return res.status(200).json({
      jsonrpc,
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    return res.status(500).json({
      jsonrpc,
      id,
      error: { code: -32603, message: err.message || "Internal error" },
    });
  }
};
