const express = require('express');
const {
  createTrip,
  getAllTrips,
  getTripById,
  addParticipant,
  removeParticipant,
} = require('../controllers/tripController');

const router = express.Router();

router.post('/', createTrip);
router.get('/', getAllTrips);
router.get('/:id', getTripById);
router.post('/:id/participants', addParticipant);
router.delete('/:id/participants/:participantId', removeParticipant);

module.exports = router;
