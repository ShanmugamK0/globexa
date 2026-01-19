import { User } from '../models/userModel.js';
import jwt from 'jsonwebtoken';

export const isAuthenticated = async(req, res, next) => {
	try {
		const authHeader = req.headers.authorization;
		if(!authHeader || !authHeader.startsWith("Bearer ")) {
			return res.status(500).json({success: false, message: 'Token is missing or invalid'});
		}

		const token = authHeader.split(" ")[1];
		let decoded;
		try {
			decoded = jwt.verify(token, process.env.SECRET_KEY)
		} catch(err) {
			return res.status(500).json({success: false, message: err.message});
		}

		const user = await User.findById(decoded.id);
		if(!user) {
			return res.status(404).json({success: false, message: 'User not found'});
		}

		req.user = user;
		req.userId = user._id;
		next();
	} catch(e) {
		return res.status(500).json({success: false, message: e.message});
	}
}