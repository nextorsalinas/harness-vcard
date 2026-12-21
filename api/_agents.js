// Registro de agentes de Arnes. `role` indica quién puede usarlos.
const rubiChequesPrompt = require("./_rubi-cheques-prompt");

const AGENTS = {
  "rubi-cheques": {
    id: "rubi-cheques",
    name: "RuBi Cheques",
    description: "Asistente analítica ejecutiva de Cheques Nacional (datos de Superset)",
    role: "admin", // maneja datos corporativos: requiere la contraseña de administrador
    model: "deepseek-chat",
    maxSteps: 8,
    systemPrompt: rubiChequesPrompt,
    tools: "superset",
  },
};

function getAgent(id) {
  return AGENTS[id] || null;
}

function listAgentsForRole(role) {
  return Object.values(AGENTS)
    .filter((a) => a.role !== "admin" || role === "admin")
    .map(({ id, name, description }) => ({ id, name, description }));
}

module.exports = { getAgent, listAgentsForRole };
