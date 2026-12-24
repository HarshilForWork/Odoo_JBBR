const crypto = require("crypto");
const User = require("../models/User");
const Question = require("../models/Question");
const Answer = require("../models/Answer");

// Demo content so a fresh in-memory database is not empty
module.exports = async () => {
  if (await Question.exists({})) return;
  const [maya, sam] = await Promise.all(
    ["maya", "sam"].map((username) =>
      User.create({ username, email: `${username}@example.com`, password: crypto.randomBytes(16).toString("hex") })
    )
  );
  const posts = [
    ["How do I centre a div?", "I have tried margins and floats. What is the shortest way today?", ["css"], "Use <code>display: grid; place-items: center;</code> on the parent."],
    ["What is the difference between let and const?", "Both are block scoped, so when should I pick one?", ["javascript"], "<code>const</code> cannot be reassigned. Use it unless you need to reassign."],
    ["Why does my useEffect run twice?", "It only happens in development.", ["react"], null],
  ];
  for (const [title, description, tags, reply] of posts) {
    const question = await Question.create({ title, description: `<p>${description}</p>`, tags, author: maya._id });
    if (!reply) continue;
    const answer = await Answer.create({ content: `<p>${reply}</p>`, question: question._id, author: sam._id, isAccepted: true });
    question.answers.push(answer._id);
    await question.save();
  }
};
