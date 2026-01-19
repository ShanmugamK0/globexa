import mongoose from 'mongoose';

const connectDb = async() => {
	try {
		await mongoose.connect(`${process.env.MONGO_URI}/mern_auth_app`);
		console.log('Database connected successfully');
	} catch(e) {
		console.log(e)
	}
}

export default connectDb;