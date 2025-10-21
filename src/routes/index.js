const express = require('express');
const router = express.Router();

router.get('/', (req, res) => {
  res.render('index', { title: 'Blood Bank Management System' });
});

module.exports = { router };
