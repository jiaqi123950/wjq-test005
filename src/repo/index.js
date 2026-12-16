'use strict';
const config = require('../config');

const repo = config.useSupabase
  ? require('./supabase')
  : require('./json');

module.exports = repo;
