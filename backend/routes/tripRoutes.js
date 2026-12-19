const express = require('express');
const { requireAuth } = require('../middleware/authMiddleware');
const {
  createTrip,
  getAllTrips,
  getTripById,
  addParticipant,
  removeParticipant,
} = require('../controllers/tripController');

const router = express.Router();

router.use(requireAuth);

router.post('/', createTrip);
router.get('/', getAllTrips);
router.get('/:id', getTripById);
router.post('/:id/participants', addParticipant);
router.delete('/:id/participants/:participantId', removeParticipant);

module.exports = router;
