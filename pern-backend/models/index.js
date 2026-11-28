/**
 * Models barrel — re-exports every model function for backward compatibility.
 * All existing require('../db') imports continue to work unchanged.
 */

const connection = require('./connection');
const device = require('./device');
const sensor = require('./sensor');
const alert = require('./alert');
const user = require('./user');
const organization = require('./organization');
const ai = require('./ai');
const compliance = require('./compliance');
const data = require('./data');
const retention = require('./retention');
const support = require('./support');

module.exports = {
  ...connection,
  ...device,
  ...sensor,
  ...alert,
  ...user,
  ...organization,
  ...ai,
  ...compliance,
  ...data,
  ...retention,
  ...support,
};
