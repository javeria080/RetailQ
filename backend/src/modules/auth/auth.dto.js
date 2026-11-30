/**
 * RETAILQ - Auth DTO (Data Transfer Object)
 * Strips sensitive fields (passwordHash) before sending user data to client.
 */
function toUserDTO(user) {
  if (!user) return null;
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    role: user.role,
    status: user.status,
    avatarUrl: user.avatarUrl,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
}

module.exports = { toUserDTO };
