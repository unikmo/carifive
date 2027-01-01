"use strict";
const nodemailer=require("nodemailer");
function configured(){return !!(process.env.CARIFIVE_SMTP_HOST&&process.env.CARIFIVE_SMTP_USER&&process.env.CARIFIVE_SMTP_PASS&&process.env.CARIFIVE_REPORT_FROM);}
async function sendReport({email,pdf},transport){
  if(!transport&&!configured())throw Error("mail-unavailable");
  const port=Number(process.env.CARIFIVE_SMTP_PORT||587);
  const smtp=transport||nodemailer.createTransport({host:process.env.CARIFIVE_SMTP_HOST,port,secure:port===465,requireTLS:port!==465,auth:{user:process.env.CARIFIVE_SMTP_USER,pass:process.env.CARIFIVE_SMTP_PASS},connectionTimeout:8000,greetingTimeout:8000,socketTimeout:15000});
  const info=await smtp.sendMail({from:process.env.CARIFIVE_REPORT_FROM||"reports@carifive.de",to:email,subject:"Your CariFive Executive Growth Report",text:"Your Executive Growth & Conversion Report is attached. It includes your strategic assessment and three tailored campaign examples.\n\nCariFive",attachments:[{filename:"CariFive-Executive-Growth-Report.pdf",content:pdf,contentType:"application/pdf"}],disableFileAccess:true,disableUrlAccess:true});
  if(!Array.isArray(info.accepted)||!info.accepted.some(x=>String(x).toLowerCase()===email.toLowerCase()))throw Error("mail-not-accepted");
  return true;
}
module.exports={configured,sendReport};
