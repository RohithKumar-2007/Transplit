const express = require('express');
const {
  createRepayment,
  getTripRepayments,
  getPairRepayments,
} = require('../controllers/repaymentController');

const router = express.Router();

router.post('/', createRepayment);
router.get('/trip/:tripId', getTripRepayments);
router.get('/trip/:tripId/pair/:fromParticipantId/:toParticipantId', getPairRepayments);

module.exports = router;
