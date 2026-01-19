import nodemailer from 'nodemailer';

export const emailVerify = async(token, email) => {
	try {
		const transporter = nodemailer.createTransport({
			host: "smtp.gmail.com",
			port: 587,
			secure: false,
			auth: {
				user: process.env.MAIL_USER,
				pass: process.env.MAIL_PASS
			}
		});

		const mailConfiguration = {
			from: process.env.MAIL_USER,
			to: email,
			subject: "Email Verification",
			html: `<a href="http://localhost:3000/email-verify/${token}">Click Here</a>`
		};

		transporter.sendMail(mailConfiguration, function(err, info) {
			if(err) {
				throw new Error(err);
			}

			console.log('Email send successfully');
			console.log(info);
		});
	} catch(e) {
		console.log(e);
	}
}

export const otpVerify = async(otp, email) => {
	try {
		const transporter = nodemailer.createTransport({
			host: "smtp.gmail.com",
			port: 587,
			secure: false,
			auth: {
				user: process.env.MAIL_USER,
				pass: process.env.MAIL_PASS
			}
		});

		const mailConfiguration = {
			from: process.env.MAIL_USER,
			to: email,
			subject: "OTP Verification",
			html: `<h3>${otp}</h3>
				<a href="http://localhost:3000/otp-verify/${email}">Click Here</a>`
		};

		transporter.sendMail(mailConfiguration, function(err, info) {
			if(err) {
				throw new Error(err);
			}

			console.log('OTP send successfully');
			console.log(info);
		});
	} catch(e) {
		console.log(e);
	}
}