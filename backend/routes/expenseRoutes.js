const express = require('express');
const { requireAuth } = require('../middleware/authMiddleware');
const {
  createExpense,
  getTripExpenses,
  getExpenseById,
  updateExpense,
  deleteExpense,
} = require('../controllers/expenseController');

const router = express.Router();

router.use(requireAuth);

router.post('/:tripId/expenses', createExpense);
router.get('/:tripId/expenses', getTripExpenses);
router.get('/:tripId/expenses/:expenseId', getExpenseById);
router.put('/:tripId/expenses/:expenseId', updateExpense);
router.delete('/:tripId/expenses/:expenseId', deleteExpense);

module.exports = router;
