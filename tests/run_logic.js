const m=require('../app.js');const i=JSON.parse(process.argv[2]);const mode=process.argv[3];
if(mode==='salary')console.log(JSON.stringify({v:m.salaryIncome(i.x)}));
else if(mode==='dep')console.log(JSON.stringify(m.dependencyStatus(i.G)));
else console.log(JSON.stringify(m.analyze(i)));
