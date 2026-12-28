Build a quiz of three questions, one at a time.

- 1: "What is the capital of France?" Paris, Rome, Madrid. 2: "What is 7 times 8?" 54, 56, 64. 3: "Which planet is largest?" Mars, Earth, Jupiter. The right answers are Paris, 56 and Jupiter.
- The question is the page's main heading, and a line reads "Question 1 of 3".
- The answers are radio buttons. A button "Check" is disabled until one is chosen. Pressing it shows "Right" or "Wrong: the answer is Paris", locks the answers, and is replaced by a button "Next", or "See score" on the last question.
- At the end the heading is "You scored 2 of 3", with a button "Start again" that begins afresh with nothing chosen.
- Each question has its own address, /question/1 and so on, and the score is at /score. The browser's Back button goes to the previous question, which still shows the answer given.
- Opening /question/3 or /score directly before the earlier questions are answered goes to the first unanswered question.
