const express = require('express');
const {
  createExpense,
  getTripExpenses,
  getExpenseById,
  deleteExpense,
} = require('../controllers/expenseController');

const router = express.Router();

router.post('/:tripId/expenses', createExpense);
router.get('/:tripId/expenses', getTripExpenses);
router.get('/:tripId/expenses/:expenseId', getExpenseById);
router.delete('/:tripId/expenses/:expenseId', deleteExpense);

module.exports = router;
