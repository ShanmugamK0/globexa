export const rolePermissions = {
  superAdmin: {
    view: true,
    create: true,
    update: true,
    delete: true
  },
  admin: {
    view: true,
    create: true,
    update: true,
    delete: false
  },
  user: {
    view: true,
    create: false,
    update: false,
    delete: false
  }
};
