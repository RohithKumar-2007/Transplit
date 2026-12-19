const express = require('express');
const { requireAuth } = require('../middleware/authMiddleware');
const {
  createRepayment,
  getTripRepayments,
  getPairRepayments,
} = require('../controllers/repaymentController');

const router = express.Router();

router.use(requireAuth);

router.post('/', createRepayment);
router.get('/trip/:tripId', getTripRepayments);
router.get('/trip/:tripId/pair/:fromParticipantId/:toParticipantId', getPairRepayments);

module.exports = router;
