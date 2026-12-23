const Question = require("../models/Question");
const Answer = require("../models/Answer");
const Notification = require("../models/Notification");

// Deletes questions plus their answers and notifications.
exports.deleteQuestions = async (filter) => {
  const ids = await Question.find(filter).distinct("_id");
  await Answer.deleteMany({ question: { $in: ids } });
  await Notification.deleteMany({ question: { $in: ids } });
  await Question.deleteMany({ _id: { $in: ids } });
};

exports.deleteAnswers = async (filter) => {
  const ids = await Answer.find(filter).distinct("_id");
  await Question.updateMany({ answers: { $in: ids } }, { $pull: { answers: { $in: ids } } }, { timestamps: false });
  await Answer.deleteMany({ _id: { $in: ids } });
};
