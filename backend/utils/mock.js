const crypto = require("crypto");
const User = require("../models/User");
const Question = require("../models/Question");
const Answer = require("../models/Answer");

// Fixed ids keep demo links and the demo login working across wipes
const id = (n) => String(n).padStart(24, "0");
const DEMO = { username: "demo", email: "demo@stackit.app", password: "demo1234" };
// Public on purpose, for the demo admin button. Never reuse the real admin's password here
const DEMO_ADMIN = { username: "demoadmin", email: "demo-admin@stackit.app", password: "demoadmin1234", role: "admin" };

// Demo account and content, so a fresh database is not empty
module.exports = async () => {
  if (await Question.exists({})) return;
  const random = () => crypto.randomBytes(16).toString("hex");
  await User.create({ _id: id(4), ...DEMO_ADMIN });
  const [demo, maya, sam] = await Promise.all(
    [DEMO, { username: "maya", email: "maya@example.com", password: random() }, { username: "sam", email: "sam@example.com", password: random() }].map(
      (user, i) => User.create({ _id: id(i + 1), ...user })
    )
  );
  const posts = [
    [demo, "How do I centre a div?", "I have tried margins and floats. What is the shortest way today?", ["css"], "Use <code>display: grid; place-items: center;</code> on the parent."],
    [maya, "What is the difference between let and const?", "Both are block scoped, so when should I pick one?", ["javascript"], "<code>const</code> cannot be reassigned. Use it unless you need to reassign."],
    [maya, "Why does my useEffect run twice?", "It only happens in development.", ["react"], null],
  ];
  for (const [i, [author, title, description, tags, reply]] of posts.entries()) {
    const question = await Question.create({ _id: id(11 + i), title, description: `<p>${description}</p>`, tags, author: author._id });
    if (!reply) continue;
    const answer = await Answer.create({ _id: id(21 + i), content: `<p>${reply}</p>`, question: question._id, author: sam._id, isAccepted: true });
    question.answers.push(answer._id);
    await question.save();
  }
};
