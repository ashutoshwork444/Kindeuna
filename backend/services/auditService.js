const { AuditLog } = require('../models');

async function writeAuditLog(input) {
  return AuditLog.create({
    actorUserId: input.actorUserId,
    merchantAccountId: input.merchantAccountId,
    action: input.action,
    entityType: input.entityType,
    entityId: String(input.entityId),
    metadata: input.metadata
  });
}

module.exports = { writeAuditLog };
