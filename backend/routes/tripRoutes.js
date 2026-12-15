const express = require('express');
const {
  createTrip,
  getAllTrips,
  getTripById,
} = require('../controllers/tripController');

const router = express.Router();

router.post('/', createTrip);
router.get('/', getAllTrips);
router.get('/:id', getTripById);

module.exports = router;
