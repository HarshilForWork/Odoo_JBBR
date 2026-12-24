const Question = require("../models/Question");
const Answer = require("../models/Answer");
const Notification = require("../models/Notification");
const Image = require("../models/Image");

const deleteImages = (posts) => {
  const ids = posts.flatMap((p) => p.images).map((url) => /^\/uploads\/([a-f0-9]{24})$/.exec(url)?.[1]);
  return Image.deleteMany({ _id: { $in: ids.filter(Boolean) } });
};

// Deletes questions plus their answers and notifications.
exports.deleteQuestions = async (filter) => {
  const ids = await Question.find(filter).distinct("_id");
  await deleteImages(await Question.find({ _id: { $in: ids } }, "images"));
  await deleteImages(await Answer.find({ question: { $in: ids } }, "images"));
  await Answer.deleteMany({ question: { $in: ids } });
  await Notification.deleteMany({ question: { $in: ids } });
  await Question.deleteMany({ _id: { $in: ids } });
};

exports.deleteAnswers = async (filter) => {
  const ids = await Answer.find(filter).distinct("_id");
  await Question.updateMany({ answers: { $in: ids } }, { $pull: { answers: { $in: ids } } }, { timestamps: false });
  await deleteImages(await Answer.find({ _id: { $in: ids } }, "images"));
  await Answer.deleteMany({ _id: { $in: ids } });
};
