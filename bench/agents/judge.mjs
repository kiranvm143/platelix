// The independent browser test for bench/agents/TASK.md: node bench/agents/judge.mjs TASK path/to/dist
import http from "node:http"; import { readFileSync, existsSync } from "node:fs"; import { join, extname } from "node:path";
import { createRequire } from "node:module"; const { chromium } = createRequire(import.meta.url)("playwright");
const [task, dist] = process.argv.slice(2); const types={".html":"text/html",".js":"text/javascript",".wasm":"application/wasm",".css":"text/css",".svg":"image/svg+xml"};
let api = null; const posts=[];
const server=http.createServer((q,r)=>{const u=new URL(q.url,"http://x");
 if(u.pathname.startsWith("/api/")){let b="";q.on("data",d=>b+=d).on("end",()=>{if(q.method==="POST")posts.push(b);const a=api(q.method,u.pathname,b);setTimeout(()=>r.writeHead(a.status,{"content-type":"application/json"}).end(a.body??""),a.wait??0)});return}
 let f=join(dist,u.pathname);if(!extname(u.pathname)||!existsSync(f))f=join(dist,"index.html");
 r.writeHead(200,{"content-type":types[extname(f)]??"text/plain","content-security-policy":"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'"}).end(readFileSync(f))});
await new Promise(k=>server.listen(0,"127.0.0.1",k)); const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch(); const ctx=await browser.newContext({viewport:{width:900,height:800}}); let page; const errs=[]; const fresh=async(path="/")=>{await page?.close();page=await ctx.newPage();page.setDefaultTimeout(2500);page.on("pageerror",e=>errs.push(e.message));await page.goto(base+path);await page.waitForTimeout(150)};
let pass=0,total=0; const check=async(name,f)=>{total++;try{const r=await f();if(r===false)throw Error("not so");pass++;console.log("  pass",name)}catch(e){console.log("  FAIL",name,"-",String(e.message).split("\n")[0].slice(0,140))}};
const btn=(n,i=page)=>i.getByRole("button",{name:n,exact:true}), lab=n=>page.getByLabel(n,{exact:true}), see=async t=>{await page.getByText(t).first().waitFor()}, h=async t=>{await page.getByRole("heading",{name:t,exact:true}).first().waitFor()};
const text=()=>page.evaluate(()=>[...document.body.children].filter(n=>getComputedStyle(n).clipPath!=="inset(50%)").map(n=>n.innerText).join("\n"));
if(task==="expenses"){
 const add=async(d,a,c)=>{await lab("Description").fill(d);await lab("Amount").fill(a);if(c)await lab("Category").selectOption({label:c});await btn("Add expense").click()}; const rows=()=>page.getByRole("listitem");
 await fresh();
 await check("starts at zero",()=>see("Total: ₹0"));
 await check("category offers the three",async()=>JSON.stringify((await lab("Category").locator("option").allTextContents()).map(s=>s.trim()))==='["Food","Travel","Other"]');
 await check("an empty description adds nothing",async()=>{await add("","100","Food");return await rows().count()===0});
 await check("and says so by the field",async()=>{const b=await text();await fresh();return b.length>(await text()).length});
 for(const bad of["0","-5","2.5","abc",""])await check(`amount ${JSON.stringify(bad)} adds nothing`,async()=>{await fresh();await add("Tea",bad,"Food").catch(()=>{});return await rows().count()===0});
 await fresh();
 await check("a good one is added",async()=>{await add("Tea","250","Food");const t=await rows().first().innerText();return await rows().count()===1&&t.includes("Tea")&&t.includes("₹250")&&t.includes("Food")});
 await check("fields are emptied, without errors",async()=>await lab("Description").inputValue()===""&&await lab("Amount").inputValue()===""&&await page.locator('[aria-invalid="true"]').count()===0);
 await check("total follows",async()=>{await add("Bus","50","Travel");await add("Lunch","100","Food");await see("Total: ₹400")});
 await check("Show narrows list and total",async()=>{await lab("Show").selectOption({label:"Food"});await see("Total: ₹350");return await rows().count()===2});
 await check("Show Other is empty",async()=>{await lab("Show").selectOption({label:"Other"});await see("Total: ₹0");return await rows().count()===0});
 await lab("Show").selectOption({label:"All"}).catch(()=>{});
 const ask=async()=>{await btn("Delete",rows().filter({hasText:"Bus"})).click();await page.getByRole("dialog").waitFor()};
 await check("Delete asks in a dialog",ask);
 await check("Keep keeps",async()=>{await btn("Keep").click();await page.getByRole("dialog").waitFor({state:"hidden"});return await rows().count()===3});
 await check("Escape keeps",async()=>{await ask();await page.keyboard.press("Escape");await page.getByRole("dialog").waitFor({state:"hidden"});return await rows().count()===3});
 await check("Yes, delete deletes that one",async()=>{await ask();await btn("Yes, delete").click();await see("Total: ₹350");return await rows().count()===2&&!(await text()).includes("Bus")});
 await check("Enter in a field adds too",async()=>{await lab("Description").fill("Pen");await lab("Amount").fill("5");await page.keyboard.press("Enter");await page.waitForTimeout(100);return await rows().count()===3});
}
if(task==="quiz"){
 const pick=n=>page.getByRole("radio",{name:n,exact:true}).check(); const path=()=>new URL(page.url()).pathname;
 await fresh();
 await check("opens on question 1",async()=>{await h("What is the capital of France?");await see("Question 1 of 3");return path()==="/question/1"});
 await check("Check waits for a choice",async()=>await btn("Check").isDisabled());
 await check("a wrong answer",async()=>{await pick("Rome");await btn("Check").click();await see("Wrong: the answer is Paris")});
 await check("answers lock, Next replaces Check",async()=>await page.getByRole("radio",{name:"Paris"}).isDisabled()&&await btn("Check").count()===0&&await btn("Next").count()===1);
 await check("question 2",async()=>{await btn("Next").click();await h("What is 7 times 8?");await see("Question 2 of 3");return path()==="/question/2"&&await page.getByRole("radio",{checked:true}).count()===0});
 await check("a right answer",async()=>{await pick("56");await btn("Check").click();await page.getByText("Right",{exact:true}).waitFor()});
 await check("Back shows the answer given",async()=>{await page.goBack();await h("What is the capital of France?");return await page.getByRole("radio",{name:"Rome"}).isChecked()&&(await text()).includes("Wrong: the answer is Paris")});
 await check("and forward again",async()=>{await page.goForward();await h("What is 7 times 8?");return await page.getByRole("radio",{name:"56"}).isChecked()});
 await check("the last says See score",async()=>{await btn("Next").click();await h("Which planet is largest?");await pick("Jupiter");await btn("Check").click();await btn("See score").waitFor()});
 await check("the score",async()=>{await btn("See score").click();await h("You scored 2 of 3");return path()==="/score"});
 await check("Start again is afresh",async()=>{await btn("Start again").click();await h("What is the capital of France?");return path()==="/question/1"&&await page.getByRole("radio",{checked:true}).count()===0&&await btn("Check").isDisabled()});
 await check("/question/3 first goes to 1",async()=>{await fresh("/question/3");await h("What is the capital of France?");return path()==="/question/1"});
 await check("/score first goes to 1",async()=>{await fresh("/score");await h("What is the capital of France?");return path()==="/question/1"});
}
if(task==="contacts"){
 let all,mode; const reset=()=>{all=[{id:1,name:"Asha Patil",email:"asha@example.com"},{id:2,name:"Ravi Kumar",email:"ravi@example.com"},{id:3,name:"Neha <b>Joshi</b>",email:"neha@example.com"}];mode="ok";posts.length=0};reset();
 api=(m,p,b)=>{if(m==="GET")return mode==="fail"?{status:500}:{status:200,body:JSON.stringify(all),wait:mode==="slow"?600:0};const x=JSON.parse(b);if(mode==="refuse")return{status:422,body:JSON.stringify({field:"email",message:"Already used."})};const c={id:all.length+1,...x};all.push(c);return{status:201,body:JSON.stringify(c)}};
 mode="slow";await fresh(); await check("Loading while it loads",()=>see("Loading")); await check("lists links by name",async()=>{await page.getByRole("link",{name:"Neha <b>Joshi</b>",exact:true}).waitFor();return await page.getByRole("link",{name:/Asha|Ravi|Neha/}).count()===3&&!(await text()).includes("Loading")}); mode="ok";
 await check("search ignores case and is in the address",async()=>{await lab("Search").fill("RAVI");await page.waitForTimeout(100);return await page.getByRole("link",{name:/Asha|Ravi|Neha/}).count()===1&&new URL(page.url()).searchParams.get("q")==="RAVI"});
 await check("a reload keeps it",async()=>{await page.reload();await page.getByRole("link",{name:"Ravi Kumar"}).waitFor();return await lab("Search").inputValue()==="RAVI"&&await page.getByRole("link",{name:/Asha|Neha/}).count()===0});
 await check("no match",async()=>{await lab("Search").fill("zzz");await see("No contacts found")});
 await check("a contact's page",async()=>{await fresh("/");await page.getByRole("link",{name:"Asha Patil"}).click();await h("Asha Patil");await see("asha@example.com");return new URL(page.url()).pathname==="/contact/1"});
 await check("All contacts",async()=>{await page.getByRole("link",{name:"All contacts"}).click();await h("Contacts")});
 await check("opened directly",async()=>{await fresh("/contact/2");await h("Ravi Kumar")});
 await check("no such contact",async()=>{await fresh("/contact/99");await see("No such contact")});
 await check("empty fields send nothing",async()=>{await fresh("/");await page.getByRole("link",{name:"Add contact"}).click();await btn("Save").click();await page.waitForTimeout(100);return posts.length===0&&new URL(page.url()).pathname==="/new"});
 await check("a bad email sends nothing",async()=>{await lab("Name").fill("Om");await lab("Email").fill("om");const b=await text();await btn("Save").click();await page.waitForTimeout(100);return posts.length===0&&(await text())!==""&&b!==null});
 await check("a refusal shows",async()=>{mode="refuse";await lab("Email").fill("om@example.com");await btn("Save").click();await see("Already used.")});
 await check("the same can be sent again",async()=>{mode="ok";await btn("Save").click();await h("Om");return posts.length===2&&posts[1]==='{"name":"Om","email":"om@example.com"}'&&new URL(page.url()).pathname==="/contact/4"});
 await check("and the list has it",async()=>{await page.getByRole("link",{name:"All contacts"}).click();await page.getByRole("link",{name:"Om",exact:true}).waitFor()});
 await check("a failure, then Try again",async()=>{reset();mode="fail";await fresh("/");await see("Could not load contacts");mode="ok";await btn("Try again").click();await page.getByRole("link",{name:"Asha Patil"}).waitFor();return !(await text()).includes("Could not load")});
}
if(task==="stock"){
 const rows=()=>page.locator("tbody tr"); const names=async()=>(await rows().allInnerTexts()).map(t=>/Rice|Lentils|Tea|Sugar/.exec(t)?.[0]).join(); const row=n=>rows().filter({hasText:n}); const head=n=>page.getByRole("columnheader").filter({has:btn(n)}); const tick=n=>page.getByRole("checkbox",{name:"Select "+n,exact:true}); const q=()=>new URL(page.url()).searchParams; const w=()=>page.waitForTimeout(100);
 await fresh();
 await check("opens sorted by product",async()=>{await h("Stock");return await names()==="Lentils,Rice,Sugar,Tea"});
 await check("aria-sort on that one only",async()=>await head("Product").getAttribute("aria-sort")==="ascending"&&await page.locator("[aria-sort]").count()===1);
 await check("stock and price show",async()=>{const t=await row("Rice").innerText();return t.includes("40")&&t.includes("₹60")});
 await check("Low and Sold out",async()=>{const l=await row("Lentils").innerText(),s=await row("Sugar").innerText(),r=await row("Rice").innerText();return l.includes("Low")&&!l.includes("Sold out")&&s.includes("Sold out")&&!s.includes("Low")&&!/Low|Sold/.test(r)});
 await check("sorts by price",async()=>{await btn("Price").click();await w();return await names()==="Sugar,Rice,Lentils,Tea"&&q().get("sort")==="price"&&q().get("dir")==="asc"});
 await check("and the other way",async()=>{await btn("Price").click();await w();return await names()==="Tea,Lentils,Rice,Sugar"&&q().get("dir")==="desc"&&await head("Price").getAttribute("aria-sort")==="descending"&&await page.locator("[aria-sort]").count()===1});
 await check("In stock sorts as numbers",async()=>{await btn("In stock").click();await w();return await names()==="Sugar,Lentils,Tea,Rice"});
 await check("an address opens sorted",async()=>{await fresh("/?sort=stock&dir=desc");return await names()==="Rice,Tea,Lentils,Sugar"&&await head("In stock").getAttribute("aria-sort")==="descending"});
 await check("nothing selected, no button",async()=>await btn("Remove selected").count()===0);
 await check("2 selected",async()=>{await tick("Rice").check();await tick("Tea").check();await see("2 selected");return await btn("Remove selected").isVisible()});
 await check("sorting keeps the ticks",async()=>{await btn("Product").click();await w();return await tick("Rice").isChecked()&&await tick("Tea").isChecked()&&!await tick("Sugar").isChecked()&&await names()==="Lentils,Rice,Sugar,Tea"});
 await check("removes both",async()=>{await btn("Remove selected").click();await see("Removed 2 products");return await names()==="Lentils,Sugar"&&await btn("Remove selected").count()===0});
 await check("Undo brings them back unticked",async()=>{await btn("Undo").click();await w();return await names()==="Lentils,Rice,Sugar,Tea"&&await page.getByRole("checkbox",{checked:true}).count()===0&&await btn("Undo").count()===0&&!(await text()).includes("Removed 2")});
 await check("Take one is disabled at 0",async()=>await btn("Take one Sugar").isDisabled()&&await btn("Take one Tea").isEnabled());
 await check("Add one, and Low again",async()=>{await btn("Add one Sugar").click();await w();const t=await row("Sugar").innerText();return t.includes("Low")&&!t.includes("Sold out")&&await btn("Take one Sugar").isEnabled()});
 await check("the order follows",async()=>{await btn("In stock").click();for(let i=0;i<5;i++)await btn("Add one Sugar").click();await w();return await names()==="Lentils,Sugar,Tea,Rice"});
 await check("Undo is for the last removal",async()=>{await tick("Tea").check();await btn("Remove selected").click();await w();for(const n of["Rice","Sugar"])await tick(n).check();await btn("Remove selected").click();await see("Removed 2 products");await btn("Undo").click();await w();return await names()==="Lentils,Sugar,Rice"});
 await check("Nothing in stock",async()=>{for(const n of["Lentils","Rice","Sugar"])await tick(n).check();await btn("Remove selected").click();await see("Nothing in stock");return await page.locator("table:visible").count()===0});
 await check("Undo from empty",async()=>{await btn("Undo").click();await w();return await rows().count()===3});
}
if(task==="seats"){
 let mode="ok"; const all=[["A1",200,false],["A2",200,false],["A3",200,true],["B1",250,false],["B2",250,false],["B3",250,false]].map(([id,price,taken])=>({id,price,taken}));
 api=(m,p,b)=>{if(m==="GET")return{status:200,body:JSON.stringify(all),wait:mode==="slow"?500:0};if(mode==="clash")return{status:409,body:'{"taken":["B1"]}'};return{status:201,body:"{}",wait:mode==="long"?4600:300}};
 const seat=(id,p)=>btn(`${id}, ₹${p}`); const on=async(id,p)=>await seat(id,p).getAttribute("aria-pressed"); const w=(n=100)=>page.waitForTimeout(n); const path=()=>new URL(page.url()).pathname;
 mode="slow"; await fresh();
 await check("Loading seats",async()=>{await h("Choose your seats");await see("Loading seats")});
 await check("seats, and one is taken",async()=>{await seat("A1",200).waitFor();return await btn("A3, taken").isDisabled()&&!(await text()).includes("Loading")&&await on("A1",200)==="false"}); mode="ok";
 await check("No seats chosen",()=>see("No seats chosen"));
 await check("one, then two",async()=>{await seat("A1",200).click();await see("1 seat, ₹200");await seat("B1",250).click();await see("2 seats, ₹450");return await on("A1",200)==="true"&&await on("A2",200)==="false"});
 await check("a fourth is refused",async()=>{await seat("A2",200).click();await seat("B2",250).click();await see("You can choose up to 3 seats");return await on("B2",250)==="false"&&(await text()).includes("3 seats, ₹650")});
 await check("letting go clears the message",async()=>{await seat("A2",200).click();await see("2 seats, ₹450");return !(await text()).includes("You can choose up to")});
 await check("released after four seconds from the last press",async()=>{await w(2500);await seat("A2",200).click();await w(2500);if(!(await text()).includes("3 seats, ₹650"))throw Error("released early");await w(2000);await see("Your seats were released");await see("No seats chosen");return await on("A1",200)==="false"});
 await check("the next press clears that",async()=>{await seat("A1",200).click();await see("1 seat, ₹200");return !(await text()).includes("were released")});
 await check("no name sends nothing",async()=>{await btn("Book").click();await see("Enter your name");return posts.length===0});
 await check("no seat sends nothing",async()=>{await fresh();await lab("Your name").fill("Om");await btn("Book").click();await see("Choose a seat first");return posts.length===0});
 await check("a clash",async()=>{mode="clash";await seat("B1",250).click();await seat("A1",200).click();await btn("Book").click();await see("Sorry, B1 has just been taken");return posts[0]==='{"name":"Om","seats":["A1","B1"]}'&&await btn("B1, taken").isDisabled()&&await on("A1",200)==="true"&&(await text()).includes("1 seat, ₹200")});
 await check("on its way: disabled and not released",async()=>{mode="long";await seat("B2",250).click();await btn("Book").click();await w();if(!await page.getByRole("button",{name:/^Book/}).first().isDisabled())throw Error("enabled");await w(4200);if((await text()).includes("were released"))throw Error("released");await h("Booked")});
 await check("booked",async()=>{await see("Om: A1, B2");return path()==="/done"&&posts.length===2&&posts[1]==='{"name":"Om","seats":["A1","B2"]}'});
 await check("/done directly goes to /",async()=>{await fresh("/done");await h("Choose your seats");return path()==="/"});
}
if(task==="orders"){
 const w=(n=100)=>page.waitForTimeout(n); const rows=()=>page.locator("tbody tr:visible"); const who=async()=>(await rows().allInnerTexts()).map(t=>/Asha|Kiran|Meera|Neha|Ravi|Sana/.exec(t)?.[0]).join(); const tab=n=>page.getByRole("tab",{name:n,exact:true}); const col=n=>page.locator("table:visible").getByRole("columnheader").filter({has:page.getByRole("button",{name:n,exact:true})}); const cust=page=>page.getByRole("combobox",{name:"Customer"}); const at=()=>page.evaluate(()=>document.activeElement.textContent.trim()); const item=n=>page.getByRole("menuitem",{name:n,exact:true}); const key=k=>page.keyboard.press(k);
 await fresh();
 await check("opens with three",async()=>{await h("Orders");return await rows().count()===3&&(await rows().first().innerText()).includes("₹")});
 await check("real tabs",async()=>await tab("Open").getAttribute("aria-selected")==="true"&&await tab("Done").getAttribute("aria-selected")==="false"&&await page.getByRole("tablist").count()===1);
 await check("arrow keys move between tabs",async()=>{await tab("Open").focus();await key("ArrowRight");await w();const a=await at();if(await tab("Done").getAttribute("aria-selected")!=="true")await key("Enter");await w();const r=a==="Done"&&await tab("Done").getAttribute("aria-selected")==="true"&&await rows().count()===0;await tab("Open").click();return r});
 await check("sorts amounts as numbers",async()=>{await btn("Amount").click();await w();if(await who()!=="Ravi,Asha,Neha")throw Error(await who());await btn("Amount").click();await w();return await who()==="Neha,Asha,Ravi"&&await col("Amount").getAttribute("aria-sort")==="descending"&&await page.locator("table:visible [aria-sort]").count()===1});
 await check("sorts by customer",async()=>{await btn("Customer").click();await w();return await who()==="Asha,Neha,Ravi"&&await col("Customer").getAttribute("aria-sort")==="ascending"});
 await check("suggests, whatever the capitals",async()=>{await cust(page).fill("AS");await w();return await page.getByRole("option",{name:"Asha",exact:true}).isVisible()&&await page.getByRole("option",{name:"Ravi",exact:true}).filter({visible:true}).count()===0});
 await check("picks with the keyboard, without adding",async()=>{await key("ArrowDown");await key("Enter");await w();return await cust(page).inputValue()==="Asha"&&await rows().count()===3&&await page.getByRole("option").filter({visible:true}).count()===0});
 await check("a bad amount",async()=>{await lab("Amount").fill("0");await btn("Add order").click();await see("Enter an amount");return await rows().count()===3});
 await check("picks by pressing, and adds",async()=>{await cust(page).fill("");await cust(page).pressSequentially("ki");await page.getByRole("option",{name:"Kiran",exact:true}).click();await w();if(await cust(page).inputValue()!=="Kiran")throw Error("not picked");await lab("Amount").fill("75");await btn("Add order").click();await see("Added order 4");return await rows().count()===4&&await cust(page).inputValue()===""&&await lab("Amount").inputValue()===""});
 await check("not on the list",async()=>{await cust(page).fill("Nobody");await lab("Amount").fill("5");await btn("Add order").click();await see("Choose a customer from the list");return await rows().count()===4});
 await check("the message goes by itself",async()=>{await page.mouse.move(2,2);await w(10500);return !(await text()).includes("Added order 4")});
 await check("Finish one",async()=>{await btn("Finish order 4").click();await w();if(await rows().count()!==3)return false;await tab("Done").click();await w();const r=await rows().count()===1&&(await rows().innerText()).includes("Kiran");await tab("Open").click();return r});
 await check("a real menu, by keyboard",async()=>{const b=btn("Actions");await b.focus();await key("Enter");await w();if(await page.getByRole("menu").filter({visible:true}).count()!==1)throw Error("no menu");if(await at()!=="Finish all"){await key("ArrowDown");await w()}if(await at()!=="Finish all")throw Error("cursor on "+await at());await key("ArrowDown");await w();if(await at()!=="Delete done orders")throw Error("cursor on "+await at());await key("Escape");await w();return await at()==="Actions"&&!await item("Finish all").isVisible()});
 await check("pressing elsewhere closes it",async()=>{await btn("Actions").click();await item("Finish all").waitFor();await page.getByRole("heading",{name:"Orders"}).click();await w();return !await item("Finish all").isVisible()});
 await check("Finish all, and Undo those same ones",async()=>{await btn("Actions").click();await item("Finish all").click();await see("Finished 3 orders");if(await rows().count()!==0)throw Error("still open");await btn("Undo").click();await w();if(await rows().count()!==3)throw Error("not back");await tab("Done").click();await w();return await rows().count()===1});
 await check("Delete done orders",async()=>{await btn("Actions").click();await item("Delete done orders").click();await w();if(await rows().count()!==0)return false;await tab("Open").click();await w();return await rows().count()===3});
}
await check("no errors in the browser",()=>errs.length===0||(()=>{throw Error(errs[0])})());
console.log(`${task}: ${pass} of ${total}`); await browser.close(); server.close();
